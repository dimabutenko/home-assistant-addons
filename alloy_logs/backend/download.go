package main

import (
	"archive/zip"
	"bytes"
	"io/fs"
	"log"
	"maps"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// configZip packs the user's config files byte for byte, with the block definitions: no symlinks, hidden files or the
// generated logging block. With a stage.use in the files, expanded/ is the folder as Alloy runs it.
func configZip(dir string) ([]byte, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	var buf bytes.Buffer
	w := zip.NewWriter(&buf)
	add := func(name string, data []byte) error {
		f, err := w.Create(name)
		if err != nil {
			return err
		}
		_, err = f.Write(data)
		return err
	}
	files := map[string][]byte{}
	for _, e := range entries {
		name := e.Name()
		if e.Type()&fs.ModeType != 0 || strings.HasPrefix(name, ".") || !strings.HasSuffix(name, ".alloy") || name == generatedFile {
			continue
		}
		data, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil {
			return nil, err
		}
		files[name] = data
		if err := add(name, data); err != nil {
			return nil, err
		}
	}
	// The download is the backup: a broken or linked definition must not stop it.
	blocks, err := readBlocks(dir)
	if err != nil {
		log.Print("WARNING: download without blocks/: ", err)
	}
	for _, name := range slices.Sorted(maps.Keys(blocks)) {
		if blocks[name] == nil {
			continue
		}
		if err := add(blocksDir+"/"+name, blocks[name]); err != nil {
			return nil, err
		}
	}
	x, err := expand(files, blocks)
	switch {
	case err != nil:
		if err := add("expanded/ERROR.txt", []byte(err.Error()+"\n")); err != nil {
			return nil, err
		}
	case len(x.Stages) > 0:
		for _, name := range slices.Sorted(maps.Keys(x.Files)) {
			if err := add("expanded/"+name, x.Files[name]); err != nil {
				return nil, err
			}
		}
	}
	if err := w.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func download(dir string) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		data, err := configZip(dir)
		if err != nil {
			log.Print("ERROR: ", err)
			http.Error(w, "cannot read the config folder", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/zip")
		w.Header().Set("Content-Disposition", `attachment; filename="alloy-config.zip"`)
		w.Header().Set("Cache-Control", "no-store")
		if _, err := w.Write(data); err != nil {
			log.Print("ERROR: ", err)
		}
	}
}
