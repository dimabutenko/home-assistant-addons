package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

const component = `loki.relabel "s" {
  forward_to = [loki.write.default.receiver]

  rule {
    source_labels = ["a"]
    target_label  = "b"
  }
  rule {
    action        = "drop"
    source_labels = ["b"]
    regex         = "x"
  }
}
`

func TestRulesConfig(t *testing.T) {
	rules, err := ruleBlocks(component)
	if err != nil || len(rules) != 2 {
		t.Fatal(rules, err)
	}
	got := rulesConfig(rules, map[string]string{"a": "q\"\n", "__m": "é"})
	for _, want := range []string{`discovery.relabel "p2"`, `targets = [{"__m" = "é", "a" = "q\"\n"}]`, `action        = "drop"`} {
		if !strings.Contains(got, want) {
			t.Errorf("no %q in:\n%s", want, got)
		}
	}
	if strings.Count(got, "rule {") != 3 || strings.Contains(got, "forward_to") {
		t.Error(got)
	}
}

func TestRuleBlocksRefuse(t *testing.T) {
	in := func(rule string) string { return "discovery.relabel \"s\" {\n targets = []\n " + rule + "\n}" }
	for src, want := range map[string]string{
		"logging {}":                                                 "one relabel component",
		component + `local.file "x" {}`:                              "one relabel component",
		`loki.process "s" {}`:                                        "one relabel component",
		"loki.relabel \"s\" {":                                       "cannot be parsed",
		in(`rule { replacement = local.file.x.content }`):            "refers to local.file.x.content",
		in(`rule { replacement = string.format("%s", loki.a.b.c) }`): "refers to loki.a.b.c",
		in(`rule { source_labels = [other] }`):                       "refers to other",
		in(`rule { inner {} }`):                                      "holds no blocks",
		in(`rule "x" {}`):                                            "has no label",
	} {
		if _, err := ruleBlocks(src); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%q: %v, want %q", src, err, want)
		}
	}
	if _, err := ruleBlocks(in(`rule { replacement = sys.env("A") + env("B") + constants.os }`)); err != nil {
		t.Error(err)
	}
}

func TestDryRunMemory(t *testing.T) {
	memInfo := filepath.Join(t.TempDir(), "meminfo")
	if err := os.WriteFile(memInfo, []byte("MemTotal: 999 kB\nMemAvailable:    102400 kB\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	d := newDryRunner("missing", 300)
	d.memInfo = memInfo
	if _, err := d.rules(context.Background(), component, nil); err == nil || !strings.Contains(err.Error(), "100 MiB") {
		t.Fatal(err)
	}
	d.minMemory = 50 << 20
	if err := d.checkMemory(); err != nil {
		t.Fatal(err)
	}
}

func TestDryRunTimeLimit(t *testing.T) {
	d := newDryRunner(os.Args[0], 0)
	d.memInfo, d.timeout = filepath.Join(t.TempDir(), "none"), 500*time.Millisecond
	t.Setenv("TMPDIR", t.TempDir())
	t.Setenv("TMP", os.Getenv("TMPDIR"))
	started := time.Now()
	_, err := d.rules(context.Background(), component, nil)
	if err == nil || !strings.Contains(err.Error(), "was stopped") || time.Since(started) > 10*time.Second {
		t.Fatal(err)
	}
	if left, _ := os.ReadDir(os.Getenv("TMPDIR")); len(left) != 0 {
		t.Error("left behind:", left)
	}
}

func TestDryRunRequest(t *testing.T) {
	d := newDryRunner("missing", 0)
	d.mu.Lock()
	for _, c := range []struct {
		kind, body string
		status     int
	}{
		{"text/plain", `{}`, http.StatusBadRequest},
		{"application/json", `{"x":1}`, http.StatusBadRequest},
		{"application/json", `{"component":"loki.relabel \"s\" {\n rule {}\n}"}`, http.StatusConflict},
	} {
		r := httptest.NewRequest("POST", "/api/dryrun/rules", strings.NewReader(c.body))
		r.Header.Set("Content-Type", c.kind)
		w := httptest.NewRecorder()
		d.serveRules(w, r)
		if w.Code != c.status {
			t.Error(c.body, w.Code, w.Body)
		}
	}
}

func realAlloy(t *testing.T) string {
	if path, err := exec.LookPath("alloy"); err == nil {
		return path
	}
	path := `C:\Program Files\GrafanaLabs\Alloy\alloy-windows-amd64.exe`
	if _, err := os.Stat(path); err != nil {
		t.Skip("Alloy is not installed")
	}
	return path
}

func TestDryRunAlloy(t *testing.T) {
	d := newDryRunner(realAlloy(t), 0)
	got, err := d.rules(context.Background(), component, map[string]string{"a": "x", "__m": "1"})
	if err != nil {
		t.Fatal(err)
	}
	want := []Step{{Labels: map[string]string{"a": "x", "b": "x", "__m": "1"}}, {Dropped: true}}
	if !reflect.DeepEqual(got.Steps, want) || got.DurationMs == 0 {
		t.Fatalf("%+v", got)
	}
	_, err = d.rules(context.Background(), "loki.relabel \"s\" {\n rule {\n action = \"nope\"\n }\n}", nil)
	if err == nil || !strings.Contains(err.Error(), `unrecognized action type "nope"`) {
		t.Fatal(err)
	}
}
