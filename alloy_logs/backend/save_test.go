package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// The test binary stands in for `alloy validate <dir>`: it fails when a file contains INVALID.
func TestMain(m *testing.M) {
	// The test binary also stands in for an Alloy that never gets ready.
	if len(os.Args) > 1 && os.Args[1] == "run" {
		time.Sleep(time.Minute)
		os.Exit(0)
	}
	if os.Getenv("FAKE_ALLOY") == "1" && len(os.Args) == 3 && os.Args[1] == "validate" {
		files, err := readDir(os.Args[2])
		if err != nil {
			os.Exit(2)
		}
		for name, data := range files {
			// An error at the line which says BADLINE, as alloy validate writes one.
			if before, _, ok := strings.Cut(string(data), "BADLINE"); ok {
				n := strings.Count(before, "\n") + 1
				fmt.Printf("Error: %s:%d:3: bad value\n\n%d | x\n  | ^\n%d | y\n\nError: validation failed\n",
					filepath.Join(os.Args[2], name), n, n, n+1)
				os.Exit(1)
			}
			if strings.Contains(string(data), "INVALID") {
				os.Stdout.WriteString("Error: " + filepath.Join(os.Args[2], name) + ": bad\n")
				os.Exit(1)
			}
		}
		os.Exit(0)
	}
	os.Exit(m.Run())
}

const oldText = "// old\r\nlogging {}\r\n"

type env struct {
	s       *saver
	reloads []int // status of the next reloads, 200 when empty
	seen    []map[string][]byte
}

func newEnv(t *testing.T) *env {
	t.Helper()
	t.Setenv("FAKE_ALLOY", "1")
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	e := &env{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		running, err := readDir(e.s.runningDir)
		if err != nil || r.Method != http.MethodPost {
			t.Error("bad reload", r.Method, err)
		}
		e.seen = append(e.seen, running)
		if len(e.reloads) > 0 {
			status := e.reloads[0]
			e.reloads = e.reloads[1:]
			w.WriteHeader(status)
			w.Write([]byte("reload says no"))
		}
	}))
	t.Cleanup(srv.Close)
	e.s = &saver{configDir: t.TempDir(), runningDir: t.TempDir(), backupDir: filepath.Join(t.TempDir(), "backups"),
		alloy: exe, reloadURL: srv.URL, editable: true}
	for dir, files := range map[string]map[string]string{
		e.s.configDir:  {"a.alloy": oldText, "b.alloy": "// b, changed outside\n"},
		e.s.runningDir: {"a.alloy": oldText, "b.alloy": "// b\n", "gone.alloy": "// deleted outside\n", generatedFile: "logging {}\n"},
	} {
		for name, text := range files {
			put(t, filepath.Join(dir, name), text)
		}
	}
	return e
}

func put(t *testing.T, path, text string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
		t.Fatal(err)
	}
}

func (e *env) send(contentType, body string) (int, map[string]string) {
	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodPut, "/api/file", strings.NewReader(body))
	r.Header.Set("Content-Type", contentType)
	handler(e.s, &dryRunner{}, nil).ServeHTTP(w, r)
	out := map[string]string{}
	json.Unmarshal(w.Body.Bytes(), &out)
	return w.Code, out
}

func (e *env) save(name, base, content string) (int, map[string]string) {
	return e.saveFiles(file(name, base, content))
}

func file(name, base, content string) map[string]string {
	return map[string]string{"name": name, "base": base, "content": content}
}

func (e *env) saveFiles(files ...map[string]string) (int, map[string]string) {
	body, _ := json.Marshal(map[string]any{"files": files})
	return e.send("application/json", string(body))
}

func content(t *testing.T, dir, name string) string {
	t.Helper()
	data, err := os.ReadFile(filepath.Join(dir, name))
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func backups(e *env) []string {
	names, _ := filepath.Glob(filepath.Join(e.s.backupDir, "*"))
	return names
}

// untouched checks that nothing was written and Alloy was not asked to reload.
func (e *env) untouched(t *testing.T) {
	t.Helper()
	if content(t, e.s.configDir, "a.alloy") != oldText || content(t, e.s.runningDir, "b.alloy") != "// b\n" {
		t.Error("files changed")
	}
	if len(backups(e)) != 0 || len(e.seen) != 0 {
		t.Error("backup or reload happened", backups(e), len(e.seen))
	}
}

func TestSave(t *testing.T) {
	e := newEnv(t)
	text := "// new: ключ <&>\r\nlogging {}" // no final newline
	status, body := e.save("a.alloy", hashOf([]byte(oldText)), text)
	if status != 200 {
		t.Fatal(status, body)
	}
	if content(t, e.s.configDir, "a.alloy") != text || content(t, e.s.runningDir, "a.alloy") != text {
		t.Error("not byte-exact")
	}
	// The running copy is what was validated, including changes made outside to other files.
	running, _ := readDir(e.s.runningDir)
	if len(running) != 3 || string(running["b.alloy"]) != "// b, changed outside\n" || running[generatedFile] == nil {
		t.Error("running copy", running)
	}
	if b := backups(e); len(b) != 1 || content(t, "", b[0]) != oldText {
		t.Error("backup", b)
	}
	if left, _ := filepath.Glob(filepath.Join(e.s.configDir, ".*")); len(left) != 0 {
		t.Error("temporary files left", left)
	}
	// A second save based on the same version is outdated.
	if status, _ := e.save("a.alloy", hashOf([]byte(oldText)), "// other"); status != 409 {
		t.Error(status)
	}
	if content(t, e.s.configDir, "a.alloy") != text || len(e.seen) != 1 {
		t.Error("409 changed something")
	}
}

func TestRejected(t *testing.T) {
	base := hashOf([]byte(oldText))
	for _, c := range []struct {
		name   string
		status int
		send   func(e *env) (int, map[string]string)
	}{
		{"bad JSON", 400, func(e *env) (int, map[string]string) { return e.send("application/json", "{") }},
		{"no content", 400, func(e *env) (int, map[string]string) {
			return e.send("application/json", `{"files":[{"name":"a.alloy"}]}`)
		}},
		{"not JSON type", 400, func(e *env) (int, map[string]string) { return e.send("text/plain", "{}") }},
		{"not UTF-8", 400, func(e *env) (int, map[string]string) {
			return e.send("application/json", `{"files":[{"name":"a.alloy","base":"`+base+`","content":"`+"\xff"+`"}]}`)
		}},
		{"too large", 400, func(e *env) (int, map[string]string) {
			return e.save("a.alloy", base, strings.Repeat("x", maxContent+1))
		}},
		{"no files", 400, func(e *env) (int, map[string]string) { return e.saveFiles() }},
		{"same file twice", 400, func(e *env) (int, map[string]string) {
			return e.saveFiles(file("a.alloy", base, "// x"), file("a.alloy", base, "// y"))
		}},
		{"too large together", 400, func(e *env) (int, map[string]string) {
			half := strings.Repeat("x", maxContent)
			return e.saveFiles(file("a.alloy", base, half), file("c.alloy", "", half), file("d.alloy", "", "x"))
		}},
		{"new file exists", 409, func(e *env) (int, map[string]string) { return e.save("a.alloy", "", "// x") }},
		{"one of two invalid", 422, func(e *env) (int, map[string]string) {
			return e.saveFiles(file("c.alloy", "", "// c"), file("a.alloy", base, "INVALID"))
		}},
		{"one of two outdated", 409, func(e *env) (int, map[string]string) {
			return e.saveFiles(file("c.alloy", "", "// c"), file("a.alloy", "00", "// x"))
		}},
		{"editing off", 403, func(e *env) (int, map[string]string) {
			e.s.editable = false
			return e.save("a.alloy", base, "// x")
		}},
		{"outdated", 409, func(e *env) (int, map[string]string) { return e.save("a.alloy", "00", "// x") }},
		{"invalid", 422, func(e *env) (int, map[string]string) { return e.save("a.alloy", base, "INVALID") }},
		{"no alloy binary", 500, func(e *env) (int, map[string]string) {
			e.s.alloy = filepath.Join(e.s.configDir, "missing")
			return e.save("a.alloy", base, "// x")
		}},
	} {
		t.Run(c.name, func(t *testing.T) {
			e := newEnv(t)
			status, body := c.send(e)
			if status != c.status || body["error"] == "" {
				t.Error(status, body)
			}
			if c.status == 422 && body["error"] != "Error: a.alloy: bad\n" {
				t.Errorf("%q", body["error"])
			}
			e.untouched(t)
			if _, err := os.Lstat(filepath.Join(e.s.configDir, "c.alloy")); err == nil {
				t.Error("a file was created")
			}
		})
	}
}

func TestNotFound(t *testing.T) {
	e := newEnv(t)
	put(t, filepath.Join(e.s.configDir, generatedFile), oldText)
	put(t, filepath.Join(e.s.configDir, ".hidden.alloy"), oldText)
	put(t, filepath.Join(e.s.configDir, "notes.txt"), oldText)
	if err := os.Mkdir(filepath.Join(e.s.configDir, "dir.alloy"), 0o755); err != nil {
		t.Fatal(err)
	}
	names := []string{"", "new.alloy", "../a.alloy", "sub/a.alloy", `..\a.alloy`, generatedFile, ".hidden.alloy", "notes.txt", "dir.alloy"}
	if os.Symlink(filepath.Join(e.s.configDir, "a.alloy"), filepath.Join(e.s.configDir, "link.alloy")) == nil {
		names = append(names, "link.alloy")
	} else {
		t.Log("cannot create symlinks here, not checked")
	}
	for _, name := range names {
		// Without a base the file is to be created: a missing one with a good name is allowed.
		if status, body := e.save(name, hashOf([]byte(oldText)), "// x"); status != 404 {
			t.Error(name, status, body)
		}
	}
}

func TestReloadFails(t *testing.T) {
	for _, c := range []struct {
		name    string
		reloads []int
		status  int
	}{
		{"restored", []int{400}, 502},
		{"restore fails too", []int{400, 400}, 500},
	} {
		t.Run(c.name, func(t *testing.T) {
			e := newEnv(t)
			e.reloads = c.reloads
			before, _ := readDir(e.s.runningDir)
			status, body := e.save("a.alloy", hashOf([]byte(oldText)), "// new")
			if status != c.status || !strings.Contains(body["error"], "reload says no") {
				t.Fatal(status, body)
			}
			if status == 500 && !strings.Contains(body["error"], backups(e)[0]) {
				t.Error("the backup is not named", body)
			}
			if content(t, e.s.configDir, "a.alloy") != oldText {
				t.Error("file not restored")
			}
			after, _ := readDir(e.s.runningDir)
			if len(e.seen) != 2 || len(after) != len(before) {
				t.Fatal(len(e.seen), after)
			}
			for name, data := range before {
				if string(after[name]) != string(data) || string(e.seen[1][name]) != string(data) {
					t.Error("running copy not restored", name)
				}
			}
		})
	}
}

func TestRunningCopyFails(t *testing.T) {
	e := newEnv(t)
	// A folder in the place of a file to be written.
	put(t, filepath.Join(e.s.configDir, "c.alloy"), "// c")
	if err := os.MkdirAll(filepath.Join(e.s.runningDir, "c.alloy", "x"), 0o755); err != nil {
		t.Fatal(err)
	}
	if status, body := e.save("a.alloy", hashOf([]byte(oldText)), "// new"); status != 500 {
		t.Fatal(status, body)
	}
	if content(t, e.s.configDir, "a.alloy") != oldText {
		t.Error("file not restored")
	}
}

func TestBackupPruning(t *testing.T) {
	e := newEnv(t)
	if err := os.MkdirAll(e.s.backupDir, 0o700); err != nil {
		t.Fatal(err)
	}
	// Backups of another file whose name starts the same way are not touched.
	other := filepath.Join(e.s.backupDir, "a.alloy.x.alloy.20000101T000000.000000000Z")
	put(t, other, "")
	text := oldText
	for i := range keepBackups + 3 {
		next := strings.Repeat("/", i+2)
		if status, body := e.save("a.alloy", hashOf([]byte(text)), next); status != 200 {
			t.Fatal(status, body)
		}
		text = next
	}
	b := backups(e)
	if len(b) != keepBackups+1 {
		t.Fatal(b)
	}
	// Glob sorts: oldest first, the other file's backup last.
	if content(t, "", b[0]) != strings.Repeat("/", 4) || b[len(b)-1] != other {
		t.Error("wrong backups kept", b)
	}
}

func TestPipelineSource(t *testing.T) {
	e := newEnv(t)
	w := httptest.NewRecorder()
	handler(e.s, &dryRunner{}, nil).ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/pipeline", nil))
	var p Pipeline
	if err := json.Unmarshal(w.Body.Bytes(), &p); err != nil {
		t.Fatal(err)
	}
	if !p.Editable || p.Files[0].Source != oldText || p.Files[0].Hash != hashOf([]byte(oldText)) {
		t.Error(p.Editable, p.Files[0])
	}
}

func TestCreate(t *testing.T) {
	e := newEnv(t)
	if status, body := e.saveFiles(file("c.alloy", "", "// c\n"), file("a.alloy", hashOf([]byte(oldText)), "// new")); status != 200 {
		t.Fatal(status, body)
	}
	for _, dir := range []string{e.s.configDir, e.s.runningDir} {
		if content(t, dir, "c.alloy") != "// c\n" || content(t, dir, "a.alloy") != "// new" {
			t.Error("not written", dir)
		}
	}
	// Only the replaced file has a backup.
	if len(backups(e)) != 1 {
		t.Error(backups(e))
	}
	if left, _ := filepath.Glob(filepath.Join(e.s.configDir, ".*")); len(left) != 0 {
		t.Error("temporary files left", left)
	}
}

func TestCreateFileKeepsAnExistingOne(t *testing.T) {
	path := filepath.Join(t.TempDir(), "a.alloy")
	put(t, path, "old")
	if err := createFile(path, []byte("new"), 0o644); !errors.Is(err, fs.ErrExist) {
		t.Fatal(err)
	}
	left, _ := filepath.Glob(filepath.Join(filepath.Dir(path), "*"))
	if content(t, "", path) != "old" || len(left) != 1 {
		t.Error("changed", left)
	}
}

// Two files are written, then the reload fails: the new one is removed and the replaced one restored.
func TestTwoFilesRolledBack(t *testing.T) {
	e := newEnv(t)
	e.reloads = []int{400}
	status, body := e.saveFiles(file("c.alloy", "", "// c"), file("a.alloy", hashOf([]byte(oldText)), "// new"))
	if status != 502 {
		t.Fatal(status, body)
	}
	if content(t, e.s.configDir, "a.alloy") != oldText {
		t.Error("file not restored")
	}
	for _, dir := range []string{e.s.configDir, e.s.runningDir} {
		if _, err := os.Lstat(filepath.Join(dir, "c.alloy")); !errors.Is(err, fs.ErrNotExist) {
			t.Error("the new file is left", dir, err)
		}
	}
}

func removal(name, base string) map[string]any {
	return map[string]any{"name": name, "base": base, "delete": true}
}

func (e *env) sendFiles(files ...any) (int, map[string]string) {
	body, _ := json.Marshal(map[string]any{"files": files})
	return e.send("application/json", string(body))
}

func missing(t *testing.T, dir, name string) {
	t.Helper()
	if _, err := os.Lstat(filepath.Join(dir, name)); !errors.Is(err, fs.ErrNotExist) {
		t.Error(name, "is still there", err)
	}
}

func TestDelete(t *testing.T) {
	e := newEnv(t)
	put(t, filepath.Join(e.s.configDir, "c.alloy"), "// c\n")
	code, body := e.sendFiles(file("a.alloy", hashOf([]byte(oldText)), "// new\n"), removal("c.alloy", hashOf([]byte("// c\n"))))
	if code != http.StatusOK {
		t.Fatal(code, body)
	}
	missing(t, e.s.configDir, "c.alloy")
	missing(t, e.s.runningDir, "c.alloy")
	if _, ok := e.seen[0]["c.alloy"]; ok || content(t, e.s.configDir, "a.alloy") != "// new\n" {
		t.Error("wrong files at the reload")
	}
	if len(backups(e)) != 2 {
		t.Error("backups", backups(e))
	}
}

func TestDeleteRolledBack(t *testing.T) {
	e := newEnv(t)
	e.reloads = []int{http.StatusBadRequest}
	code, body := e.sendFiles(removal("a.alloy", hashOf([]byte(oldText))))
	if code != http.StatusBadGateway {
		t.Fatal(code, body)
	}
	if content(t, e.s.configDir, "a.alloy") != oldText || content(t, e.s.runningDir, "a.alloy") != oldText {
		t.Error("not restored")
	}
}

func TestDeleteRejected(t *testing.T) {
	base := hashOf([]byte(oldText))
	for name, c := range map[string]struct {
		change map[string]any
		status int
	}{
		"no base":        {removal("a.alloy", ""), http.StatusBadRequest},
		"with content":   {map[string]any{"name": "a.alloy", "base": base, "content": "", "delete": true}, http.StatusBadRequest},
		"no content":     {map[string]any{"name": "a.alloy", "base": base}, http.StatusBadRequest},
		"changed":        {removal("a.alloy", "0"), http.StatusConflict},
		"missing":        {removal("c.alloy", base), http.StatusNotFound},
		"generated file": {removal(generatedFile, base), http.StatusNotFound},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			if code, body := e.sendFiles(c.change); code != c.status {
				t.Fatal(code, body)
			}
			e.untouched(t)
		})
	}
}
