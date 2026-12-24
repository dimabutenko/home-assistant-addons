// Command alloy-graph serves the pipeline of the *.alloy files as JSON for the graph page. It only reads. It listens on localhost,
// nginx publishes it under /pipeline/api/ through the Home Assistant Ingress.
package main

import (
	"bytes"
	"encoding/json"
	"flag"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

// generatedFile is added by run.sh to the running copy of the config, it is not part of the user's files.
const generatedFile = "zz-logging.alloy"

// Pipeline is the response of GET /api/pipeline.
type Pipeline struct {
	Files []File `json:"files"`
	// Stale: the files differ from the copy Alloy runs, the add-on was not restarted since they changed.
	Stale bool `json:"stale"`
}

func readDir(dir string) (map[string][]byte, error) {
	paths, err := filepath.Glob(filepath.Join(dir, "*.alloy"))
	if err != nil {
		return nil, err
	}
	files := map[string][]byte{}
	for _, p := range paths {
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

func handler(configDir, runningDir string) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/pipeline", func(w http.ResponseWriter, _ *http.Request) {
		config, err := readDir(configDir)
		if err != nil {
			http.Error(w, "cannot read the config folder: "+err.Error(), http.StatusInternalServerError)
			return
		}
		p := Pipeline{Files: parseFiles(config)}
		if runningDir != "" {
			running, err := readDir(runningDir)
			p.Stale = err == nil && isStale(config, running)
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		if err := json.NewEncoder(w).Encode(p); err != nil {
			log.Print(err)
		}
	})
	return mux
}

func main() {
	listen := flag.String("listen", "127.0.0.1:12347", "address to listen on")
	configDir := flag.String("config", "/homeassistant/alloy", "folder with the *.alloy files")
	runningDir := flag.String("running", "", "folder with the copy Alloy runs (empty = do not compare)")
	flag.Parse()
	server := &http.Server{Addr: *listen, Handler: handler(*configDir, *runningDir), ReadHeaderTimeout: 10 * time.Second}
	log.Fatal(server.ListenAndServe())
}
