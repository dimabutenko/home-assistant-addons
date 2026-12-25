package main

import (
	"archive/zip"
	"bytes"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

// configZip packs the user's config files byte for byte: no symlinks, hidden files or the generated logging block.
func configZip(dir string) ([]byte, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	var buf bytes.Buffer
	w := zip.NewWriter(&buf)
	for _, e := range entries {
		name := e.Name()
		if e.Type()&fs.ModeType != 0 || strings.HasPrefix(name, ".") || !strings.HasSuffix(name, ".alloy") || name == generatedFile {
			continue
		}
		data, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil {
			return nil, err
		}
		f, err := w.Create(name)
		if err != nil {
			return nil, err
		}
		if _, err := f.Write(data); err != nil {
			return nil, err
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
