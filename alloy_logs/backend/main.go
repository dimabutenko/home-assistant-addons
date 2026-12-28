// Command alloy-graph serves the pipeline of the *.alloy files as JSON for the graph page and saves edited files (save.go). It listens
// on localhost, nginx publishes it under /pipeline/api/ through the Home Assistant Ingress.
package main

import (
	"bytes"
	"encoding/json"
	"flag"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// generatedFile is added by run.sh to the running copy of the config, it is not part of the user's files.
const generatedFile = "zz-logging.alloy"

// Pipeline is the response of GET /api/pipeline.
type Pipeline struct {
	Files []File `json:"files"`
	// Blocks are the definitions of blocks/ (blocks.go).
	Blocks []Block `json:"blocks"`
	// Stale: the files, expanded, differ from the copy Alloy runs, the add-on was not restarted since they changed.
	Stale bool `json:"stale"`
	// Editable: PUT /api/file is on.
	Editable bool `json:"editable"`
}

func readDir(dir string) (map[string][]byte, error) {
	paths, err := filepath.Glob(filepath.Join(dir, "*.alloy"))
	if err != nil {
		return nil, err
	}
	files := map[string][]byte{}
	for _, p := range paths {
		// Hidden files are not part of the config, as for `*.alloy` in a shell (a `._a.alloy` of a network share).
		if strings.HasPrefix(filepath.Base(p), ".") {
			continue
		}
		data, err := os.ReadFile(p)
		if err != nil {
			return nil, err
		}
		files[filepath.Base(p)] = data
	}
	return files, nil
}

func isStale(config, running map[string][]byte) bool {
	n := 0
	for name, data := range running {
		if name == generatedFile {
			continue
		}
		n++
		if !bytes.Equal(data, config[name]) {
			return true
		}
	}
	return n != len(config)
}

func handler(s *saver, d *dryRunner, rec *recorder) http.Handler {
	configDir, runningDir := s.configDir, s.runningDir
	mux := http.NewServeMux()
	d.configDir = configDir
	mux.Handle("PUT /api/file", s)
	mux.HandleFunc("POST /api/expand", serveExpand(configDir))
	mux.HandleFunc("POST /api/block", serveBlock)
	mux.HandleFunc("POST /api/match", serveMatch)
	mux.HandleFunc("POST /api/dryrun/rules", d.serveRules)
	mux.HandleFunc("POST /api/dryrun/stages", d.serveStages)
	mux.HandleFunc("POST /api/dryrun/sample", d.serveSampleStart)
	mux.HandleFunc("GET /api/dryrun/sample/{id}", d.serveSample)
	mux.HandleFunc("GET /api/dryrun/sample/{id}/lines/{n}", d.serveSampleLine)
	mux.HandleFunc("DELETE /api/dryrun/sample/{id}", d.serveSampleCancel)
	rec.routes(mux)
	mux.HandleFunc("GET /api/download", download(configDir))
	mux.HandleFunc("GET /api/pipeline", func(w http.ResponseWriter, _ *http.Request) {
		config, err := readDir(configDir)
		if err != nil {
			http.Error(w, "cannot read the config folder: "+err.Error(), http.StatusInternalServerError)
			return
		}
		blocks, err := readBlocks(configDir)
		if err != nil {
			http.Error(w, "cannot read the config folder: "+err.Error(), http.StatusInternalServerError)
			return
		}
		p := Pipeline{Files: parseFiles(config), Blocks: parseBlocks(blocks), Editable: s.enabled()}
		if runningDir != "" {
			running, err := readDir(runningDir)
			p.Stale = err == nil && staleFiles(config, blocks, running)
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		if err := json.NewEncoder(w).Encode(p); err != nil {
			log.Print("ERROR: ", err)
		}
	})
	return mux
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == "expand" {
		if len(os.Args) != 4 {
			log.Fatal("ERROR: usage: alloy-graph expand <config folder> <output folder>")
		}
		log.SetFlags(0)
		if err := expandCommand(os.Args[2], os.Args[3]); err != nil {
			log.Fatal("ERROR: ", err)
		}
		return
	}
	listen := flag.String("listen", "127.0.0.1:12347", "address to listen on")
	configDir := flag.String("config", "/config", "folder with the *.alloy files")
	runningDir := flag.String("running", "", "folder with the copy Alloy runs (empty = do not compare)")
	editable := flag.Bool("editable", false, "allow saving files")
	alloy := flag.String("alloy", "alloy", "alloy binary, for validate and dry runs")
	reloadURL := flag.String("reload-url", "http://127.0.0.1:12346/-/reload", "Alloy reload endpoint")
	alloyURL := flag.String("alloy-url", "http://127.0.0.1:12346", "running Alloy, for the debugger")
	backupDir := flag.String("backups", "/data/backups", "folder for the previous versions of saved files")
	minMemory := flag.Uint64("dryrun-min-mem", 300, "MiB of free memory below which a dry run is refused")
	flag.Parse()
	s := &saver{configDir: *configDir, runningDir: *runningDir, backupDir: *backupDir, alloy: *alloy, reloadURL: *reloadURL,
		editable: *editable}
	server := &http.Server{Addr: *listen, Handler: handler(s, newDryRunner(*alloy, *minMemory), newRecorder(*alloyURL, *configDir, *runningDir)), ReadHeaderTimeout: 10 * time.Second}
	log.Fatal("ERROR: ", server.ListenAndServe())
}
