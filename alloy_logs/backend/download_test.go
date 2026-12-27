package main

import (
	"archive/zip"
	"bytes"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestDownload(t *testing.T) {
	dir := t.TempDir()
	put(t, filepath.Join(dir, "a.alloy"), oldText)
	put(t, filepath.Join(dir, ".hidden.alloy"), "x")
	put(t, filepath.Join(dir, "notes.txt"), "x")
	put(t, filepath.Join(dir, generatedFile), "x")
	if err := os.Mkdir(filepath.Join(dir, "sub.alloy"), 0o755); err != nil {
		t.Fatal(err)
	}
	w := httptest.NewRecorder()
	handler(&saver{configDir: dir}, &dryRunner{}, nil).ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/download", nil))
	if w.Code != http.StatusOK || w.Header().Get("Content-Type") != "application/zip" {
		t.Fatal(w.Code, w.Header())
	}
	r, err := zip.NewReader(bytes.NewReader(w.Body.Bytes()), int64(w.Body.Len()))
	if err != nil {
		t.Fatal(err)
	}
	if len(r.File) != 1 || r.File[0].Name != "a.alloy" {
		t.Fatal("wrong files", len(r.File))
	}
	f, err := r.File[0].Open()
	if err != nil {
		t.Fatal(err)
	}
	if data, err := io.ReadAll(f); err != nil || string(data) != oldText {
		t.Fatalf("%v %q", err, data)
	}
}
