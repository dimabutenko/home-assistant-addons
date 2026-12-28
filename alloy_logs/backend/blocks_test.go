package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const (
	oneBlock  = "// title: One\n// param: value Value\nstage.static_labels {\n  values = { a = \"${value}\" }\n}\n"
	usingOne  = "loki.process \"p\" {\n  forward_to = []\n  stage.use \"one\" {\n    value = \"x\"\n  }\n  stage.cri {}\n}\n"
	blockFile = "blocks/one.stages"
)

// blockEnv has a.alloy with a stage.use of blocks/one.stages and the running copy run.sh would make of them.
func blockEnv(t *testing.T) *env {
	t.Helper()
	e := newEnv(t)
	for _, dir := range []string{e.s.configDir, e.s.runningDir} {
		for _, name := range []string{"a.alloy", "b.alloy", "gone.alloy"} {
			os.Remove(filepath.Join(dir, name))
		}
	}
	if err := os.Mkdir(filepath.Join(e.s.configDir, blocksDir), 0o755); err != nil {
		t.Fatal(err)
	}
	put(t, filepath.Join(e.s.configDir, "a.alloy"), usingOne)
	put(t, filepath.Join(e.s.configDir, blockFile), oneBlock)
	if err := expandCommand(e.s.configDir, e.s.runningDir); err != nil {
		t.Fatal(err)
	}
	return e
}

func (e *env) request(method, path, body string) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	handler(e.s, &dryRunner{}, newRecorder("http://127.0.0.1:1", e.s.configDir, e.s.runningDir)).ServeHTTP(w, r)
	return w
}

func (e *env) pipeline(t *testing.T) Pipeline {
	t.Helper()
	var p Pipeline
	if err := json.Unmarshal(e.request(http.MethodGet, "/api/pipeline", "").Body.Bytes(), &p); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestPipelineBlocks(t *testing.T) {
	e := blockEnv(t)
	put(t, filepath.Join(e.s.configDir, "blocks", "slotted.stages"),
		"// param: debug Debug\n// if: debug\nstage.drop {\n  source = \"a\"\n}\nstage.slot \"extra\" {}\n")
	put(t, filepath.Join(e.s.configDir, "blocks", "wrong.stages"), "// param: unused U\nstage.cri {}\n")
	p := e.pipeline(t)
	if p.Stale {
		t.Error("stale after a start")
	}
	if len(p.Blocks) != 3 || p.Blocks[0].Name != blockFile || p.Blocks[0].Title != "One" || p.Blocks[0].Hash != hashOf([]byte(oneBlock)) ||
		p.Blocks[0].Source != oneBlock || len(p.Blocks[0].Stages) != 1 {
		t.Fatalf("%+v", p.Blocks)
	}
	if got := p.Blocks[0].Params; len(got) != 1 || got[0] != (Param{"value", "Value", true, false}) {
		t.Error(got)
	}
	if b := p.Blocks[1]; len(b.Params) != 1 || b.Params[0] != (Param{"debug", "Debug", false, true}) ||
		len(b.Slots) != 1 || b.Slots[0] != "extra" || b.Stages[1].Label != "extra" {
		t.Errorf("%+v", b)
	}
	if b := p.Blocks[2]; !strings.Contains(b.Error, "not used") || len(b.Stages) != 1 {
		t.Errorf("%+v", b)
	}

	put(t, filepath.Join(e.s.configDir, "a.alloy"), strings.Replace(usingOne, "  }\n  stage.cri",
		"    slot \"s\" {\n      stage.decolorize {}\n    }\n  }\n  stage.cri", 1))
	use := e.pipeline(t).Files[0].Components[0].Stages[0]
	if use.Type != "use" || use.Label != "one" || len(use.Args) != 1 || use.Args[0].Name != "value" || len(use.Stages) != 0 ||
		len(use.Slots) != 1 || use.Slots[0].Name != "s" || use.Slots[0].Stages[0].Type != "decolorize" {
		t.Errorf("%+v", use)
	}
	if !e.pipeline(t).Stale {
		t.Error("a place that cannot be expanded is stale")
	}
}

func TestSaveDefinition(t *testing.T) {
	e := blockEnv(t)
	changed := strings.Replace(oneBlock, "a = ", "b = ", 1)
	if status, body := e.save(blockFile, hashOf([]byte(oneBlock)), changed); status != 200 {
		t.Fatal(status, body)
	}
	if got := content(t, e.s.runningDir, "a.alloy"); !strings.Contains(got, `b = "x"`) || strings.Contains(got, useStage) {
		t.Error(got)
	}
	if _, err := os.Stat(filepath.Join(e.s.runningDir, blocksDir)); err == nil {
		t.Error("blocks/ in the running copy")
	}
	if content(t, e.s.configDir, "a.alloy") != usingOne || len(e.seen) != 1 || e.pipeline(t).Stale {
		t.Error("the file, the reload or stale", len(e.seen))
	}
	if b := backups(e); len(b) != 1 || !strings.Contains(b[0], "blocks.one.stages.") || content(t, "", b[0]) != oneBlock {
		t.Error("backup", b)
	}
	if status, _ := e.save(blockFile, hashOf([]byte(oneBlock)), oneBlock); status != 409 {
		t.Error("outdated base", status)
	}
	// A comment above the stages does not reach the running copy: no reload.
	titled := strings.Replace(changed, "One", "Other", 1)
	if status, body := e.save(blockFile, hashOf([]byte(changed)), titled); status != 200 || len(e.seen) != 1 {
		t.Error(status, body, len(e.seen))
	}
	// A new definition and its removal change nothing that runs.
	if status, body := e.save("blocks/two.stages", "", "stage.cri {}\n"); status != 200 {
		t.Fatal(status, body)
	}
	if status, body := e.sendFiles(removal("blocks/two.stages", hashOf([]byte("stage.cri {}\n")))); status != 200 || len(e.seen) != 1 {
		t.Error(status, body, len(e.seen))
	}
	missing(t, e.s.configDir, "blocks/two.stages")
	// A used one cannot go.
	status, body := e.sendFiles(removal(blockFile, hashOf([]byte(titled))))
	if status != 422 || !strings.Contains(body["error"], "a.alloy:3: unknown block") {
		t.Error(status, body)
	}
}

func TestSaveFirstDefinition(t *testing.T) {
	e := newEnv(t)
	added := func() []map[string]string {
		return []map[string]string{file("blocks/one.stages", "", oneBlock), file("c.alloy", "", usingOne)}
	}
	// Rolled back, with the folder made for it.
	e.reloads = []int{500}
	if status, body := e.saveFiles(added()...); status != 502 {
		t.Fatal(status, body)
	}
	missing(t, e.s.configDir, "c.alloy")
	missing(t, e.s.configDir, blocksDir)
	if status, body := e.saveFiles(added()...); status != 200 {
		t.Fatal(status, body)
	}
	if content(t, e.s.configDir, "blocks/one.stages") != oneBlock || !strings.Contains(content(t, e.s.runningDir, "c.alloy"), `a = "x"`) {
		t.Error("not saved")
	}
}

func TestMixedSaveRolledBack(t *testing.T) {
	e := blockEnv(t)
	running := content(t, e.s.runningDir, "a.alloy")
	e.reloads = []int{500}
	status, body := e.saveFiles(
		file(blockFile, hashOf([]byte(oneBlock)), strings.Replace(oneBlock, "a = ", "b = ", 1)),
		file("a.alloy", hashOf([]byte(usingOne)), strings.Replace(usingOne, `"x"`, `"y"`, 1)))
	if status != 502 {
		t.Fatal(status, body)
	}
	if content(t, e.s.configDir, blockFile) != oneBlock || content(t, e.s.configDir, "a.alloy") != usingOne ||
		content(t, e.s.runningDir, "a.alloy") != running {
		t.Error("not restored")
	}
}

func TestBadDefinitionNames(t *testing.T) {
	e := blockEnv(t)
	for _, name := range []string{
		"blocks/../a.stages", "blocks/sub/a.stages", "../one.stages", `blocks\a.stages`, "blocks/Upper.stages",
		"blocks/a-b.stages", "blocks/a.alloy", "blocks/.a.stages", "Blocks/a.stages", "other/a.stages", "one.stages",
		"blocks/C:a.stages", "/blocks/a.stages",
	} {
		if status, body := e.save(name, "", "stage.cri {}\n"); status != 404 {
			t.Error(name, status, body)
		}
		if w := e.request(http.MethodPost, "/api/expand", `{"files":[{"name":`+quoted(name)+`,"content":""}]}`); w.Code != 404 {
			t.Error("expand", name, w.Code)
		}
	}
	if len(e.seen) != 0 || len(backups(e)) != 0 {
		t.Error("something happened")
	}
}

func quoted(s string) string {
	q, _ := json.Marshal(s)
	return string(q)
}

func TestDefinitionSymlink(t *testing.T) {
	e := blockEnv(t)
	outside := filepath.Join(t.TempDir(), "outside")
	put(t, outside, oneBlock)
	path := filepath.Join(e.s.configDir, blockFile)
	os.Remove(path)
	if err := os.Symlink(outside, path); err != nil {
		t.Skip("cannot make a symlink: ", err)
	}
	if status, body := e.save(blockFile, hashOf([]byte(oneBlock)), "stage.cri {}\n"); status != 404 {
		t.Error(status, body)
	}
	p := e.pipeline(t)
	if !strings.Contains(p.Blocks[0].Error, "symlink") || p.Blocks[0].Source != "" || content(t, "", outside) != oneBlock {
		t.Errorf("%+v", p.Blocks)
	}
	if err := expandCommand(e.s.configDir, t.TempDir()); err == nil || !strings.Contains(err.Error(), "symlink") {
		t.Error(err)
	}
}

func TestValidationErrorNamesSource(t *testing.T) {
	e := blockEnv(t)
	bad := strings.Replace(oneBlock, "  values", "  // BADLINE\n  values", 1)
	status, body := e.save(blockFile, hashOf([]byte(oneBlock)), bad)
	want := "Error: blocks/one.stages:4: bad value (used in a.alloy:3)\n\nError: validation failed\n"
	if status != 422 || body["error"] != want {
		t.Errorf("%d %q", status, body["error"])
	}
	// After the place, in the file itself: the line moves back. Before it, the message stays as it is.
	for _, c := range []struct{ old, new, want string }{
		{"  stage.cri {}", "  // BADLINE\n  stage.cri {}", "Error: a.alloy:6: bad value\n\nError: validation failed\n"},
		{"  forward_to", "  // BADLINE\n  forward_to", "Error: a.alloy:2:3: bad value\n\n2 | x\n  | ^\n3 | y\n\nError: validation failed\n"},
	} {
		long := strings.Replace(oneBlock, "stage.static_labels", "stage.decolorize {}\nstage.static_labels", 1)
		status, body := e.saveFiles(file(blockFile, hashOf([]byte(oneBlock)), long),
			file("a.alloy", hashOf([]byte(usingOne)), strings.Replace(usingOne, c.old, c.new, 1)))
		if status != 422 || body["error"] != c.want {
			t.Errorf("%d %q", status, body["error"])
		}
	}
	// An expansion error is one of the source too.
	status, body = e.save("a.alloy", hashOf([]byte(usingOne)), strings.Replace(usingOne, "value", "other", 1))
	if status != 422 || !strings.Contains(body["error"], `a.alloy:4: block "one" has no parameter "other"`) {
		t.Error(status, body)
	}
}

func TestExpandAPI(t *testing.T) {
	e := blockEnv(t)
	var out struct {
		Files  map[string]string   `json:"files"`
		Stages map[string][]Origin `json:"stages"`
		Error  string              `json:"error"`
	}
	w := e.request(http.MethodPost, "/api/expand",
		`{"files":[{"name":"blocks/one.stages","content":`+quoted(strings.Replace(oneBlock, "a = ", "b = ", 1))+`}]}`)
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil || w.Code != 200 {
		t.Fatal(w.Code, w.Body.String(), err)
	}
	if !strings.Contains(out.Files["a.alloy"], `b = "x"`) || len(out.Stages["a.alloy"]) != 2 || out.Stages["a.alloy"][0].From.File != blockFile {
		t.Errorf("%+v", out)
	}
	if w = e.request(http.MethodPost, "/api/expand", `{"files":[]}`); w.Code != 200 || !strings.Contains(w.Body.String(), `a = \"x\"`) {
		t.Error(w.Code, w.Body.String())
	}
	w = e.request(http.MethodPost, "/api/expand", `{"files":[{"name":"blocks/one.stages","base":"x","delete":true}]}`)
	if w.Code != 422 || !strings.Contains(w.Body.String(), "unknown block") {
		t.Error(w.Code, w.Body.String())
	}
	if content(t, e.s.configDir, blockFile) != oneBlock || len(e.seen) != 0 {
		t.Error("something was saved")
	}
}

func TestDownloadBlocks(t *testing.T) {
	e := blockEnv(t)
	unzip := func() map[string]string {
		w := e.request(http.MethodGet, "/api/download", "")
		r, err := zip.NewReader(bytes.NewReader(w.Body.Bytes()), int64(w.Body.Len()))
		if err != nil {
			t.Fatal(err)
		}
		out := map[string]string{}
		for _, f := range r.File {
			in, err := f.Open()
			if err != nil {
				t.Fatal(err)
			}
			data, err := io.ReadAll(in)
			if err != nil {
				t.Fatal(err)
			}
			out[f.Name] = string(data)
		}
		return out
	}
	got := unzip()
	if len(got) != 3 || got["a.alloy"] != usingOne || got[blockFile] != oneBlock ||
		got["expanded/a.alloy"] != content(t, e.s.runningDir, "a.alloy") {
		t.Error(got)
	}
	os.Remove(filepath.Join(e.s.configDir, blockFile))
	if got := unzip(); len(got) != 2 || !strings.Contains(got["expanded/ERROR.txt"], "unknown block") {
		t.Error(got)
	}
}

func TestHiddenFiles(t *testing.T) {
	e := blockEnv(t)
	put(t, filepath.Join(e.s.configDir, "._a.alloy"), "\x00not a config")
	out := t.TempDir()
	if err := expandCommand(e.s.configDir, out); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(out, "._a.alloy")); err == nil || e.pipeline(t).Stale {
		t.Error("a hidden file is part of the config")
	}
}

func TestDryRunComponentIsExpanded(t *testing.T) {
	e := blockEnv(t)
	d := &dryRunner{configDir: e.s.configDir}
	got, err := d.expandComponent(usingOne)
	if err != nil || !strings.Contains(got, `a = "x"`) {
		t.Error(got, err)
	}
	stages, err := processStages(got)
	if err != nil || len(stages) != 2 || stages[0].kind != "static_labels" {
		t.Error(stages, err)
	}
	if _, err := d.expandComponent(strings.Replace(usingOne, `"one"`, `"none"`, 1)); err == nil {
		t.Error("an unknown block")
	}
}

// The messages of a real Alloy are moved too. Run with ALLOY=<alloy binary>.
func TestValidationErrorOfAlloy(t *testing.T) {
	alloy := os.Getenv("ALLOY")
	if alloy == "" {
		t.Skip("ALLOY is not set")
	}
	e := blockEnv(t)
	e.s.alloy = alloy
	bad := oneBlock + "stage.drop {\n  source     = \"a\"\n  expression = \"(\"\n}\n"
	status, body := e.save(blockFile, hashOf([]byte(oneBlock)), bad)
	if status != 422 || !strings.Contains(body["error"], "Error: blocks/one.stages:8: ") ||
		!strings.Contains(body["error"], "(used in a.alloy:3)") {
		t.Errorf("%d %q", status, body["error"])
	}
	if status, body := e.save(blockFile, hashOf([]byte(oneBlock)), strings.Replace(oneBlock, "a = ", "b = ", 1)); status != 200 {
		t.Error(status, body)
	}
}

func TestBlockAPI(t *testing.T) {
	e := blockEnv(t)
	post := func(name, content string) (*httptest.ResponseRecorder, Block) {
		w := e.request(http.MethodPost, "/api/block", `{"files":[{"name":"`+name+`","content":`+quoted(content)+`}]}`)
		var b Block
		_ = json.Unmarshal(w.Body.Bytes(), &b)
		return w, b
	}
	w, b := post("blocks/new.stages", "// title: T\n// param: p P\n\nstage.cri {}\n")
	if w.Code != 200 || b.Title != "" || len(b.Stages) != 1 || !strings.Contains(b.Error, "not used") {
		t.Error(w.Code, w.Body.String())
	}
	if w, b = post("blocks/new.stages", "stage.cri {"); w.Code != 200 || len(b.Stages) != 0 || !strings.HasPrefix(b.Error, "cannot expand") {
		t.Error(w.Code, w.Body.String())
	}
	if w, _ = post("a.alloy", ""); w.Code != 400 {
		t.Error(w.Code, w.Body.String())
	}
	if content(t, e.s.configDir, blockFile) != oneBlock || len(e.seen) != 0 {
		t.Error("something was saved")
	}
}
