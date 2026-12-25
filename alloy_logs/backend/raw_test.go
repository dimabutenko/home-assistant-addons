package main

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

const rawSyslog = `loki.source.syslog "net" {
  listener {
    address  = "0.0.0.0:1514"
    protocol = "udp"
    labels   = { job = "syslog" }
  }
  listener {
    address = "0.0.0.0:1601"
  }
  relabel_rules = loki.relabel.net.rules
  forward_to    = [loki.process.out.receiver] // kept
}
loki.relabel "net" {
  forward_to = [loki.process.out.receiver]
  rule {
    source_labels = ["__syslog_message_hostname"]
    target_label  = "host"
  }
  rule {
    source_labels = ["__syslog_message_app_name"]
    regex         = "kernel"
    action        = "drop"
  }
}
loki.process "out" {
  forward_to = []
}
`

// No rules and no labels: the syslog entries have no labels at all.
const rawBare = `loki.source.syslog "bare" {
  listener {
    address       = "0.0.0.0:1602"
    syslog_format = "rfc3164"
  }
  forward_to = [loki.process.out.receiver]
}
loki.process "out" {
  forward_to = []
}
`

// The rules remove every label of one stream: loki.source.api drops it, and must still do so.
const rawPush = "loki.source.api \"push\" {\r\n  http {\r\n    listen_port = 3500\r\n  }\r\n  labels = { }\r\n" +
	"  relabel_rules = loki.relabel.push.rules\r\n  forward_to = [\r\n    loki.process.out.receiver,\r\n  ]\r\n}\r\n" +
	"loki.relabel \"push\" {\r\n  forward_to = []\r\n  rule {\r\n    action = \"labeldrop\"\r\n    regex = \"alloy_compare_other\"\r\n  }\r\n}\r\n" +
	"loki.process \"out\" {\r\n  forward_to = []\r\n}\r\n"

func rawCases() map[string]string {
	return map[string]string{
		"loki.source.syslog.net":  rawSyslog,
		"loki.source.syslog.bare": rawBare,
		"loki.source.api.push":    rawPush,
		"loki.source.journal.j": "loki.source.journal \"j\" {\n\tforward_to = [loki.process.out.receiver]\n}\n" +
			"loki.process \"out\" {\n\tforward_to = []\n}\n",
	}
}

func changedConfig(config map[string][]byte, s *rawScheme) map[string][]byte {
	out := map[string][]byte{}
	for name, data := range config {
		out[name] = data
	}
	for name, data := range s.changed {
		out[name] = data
	}
	return out
}

func TestRawGenerateAndRemove(t *testing.T) {
	for id, text := range rawCases() {
		config := map[string][]byte{"a.alloy": []byte(text)}
		s, err := buildRaw(config, id)
		if err != nil {
			t.Fatal(id, err)
		}
		changed := changedConfig(config, s)
		for _, f := range parseFiles(changed) {
			if f.Error != "" {
				t.Fatal(id, f.Error)
			}
		}
		restored, err := removeRaw(changed, id)
		if err != nil || len(restored) != 1 || string(restored["a.alloy"]) != text {
			t.Fatalf("%s: %v\n%q\n%q", id, err, restored["a.alloy"], s.changed["a.alloy"])
		}
		if _, err := buildRaw(changed, id); err == nil {
			t.Fatal(id, "added twice")
		}
	}
}

func TestRawRefused(t *testing.T) {
	for text, want := range map[string]string{
		"loki.source.journal \"j\" {\n forward_to = []\n}\n":                                                                                                          "not connected",
		"loki.source.journal \"j\" { forward_to = [loki.process.o.receiver] }\nloki.process \"o\" {\n forward_to = []\n}\n":                                           "line of its own",
		"loki.source.journal \"j\" {\n labels = {raw_x = \"1\"}\n forward_to = [loki.process.o.receiver]\n}\n":                                                        "uses names",
		"loki.process \"j\" {\n forward_to = []\n}\n":                                                                                                                 "no such source",
		"loki.source.journal \"j\" {\n relabel_rules = loki.relabel.r.rules\n forward_to = [loki.relabel.r.receiver]\n}\nloki.relabel \"r\" {\n forward_to = []\n}\n": "is used by",
	} {
		_, err := buildRaw(map[string][]byte{"a.alloy": []byte(text)}, "loki.source.journal.j")
		if err == nil || !strings.Contains(err.Error(), want) {
			t.Error(want, err)
		}
	}
}

func TestRuleSets(t *testing.T) {
	_, c, _ := findComponent(parseFiles(map[string][]byte{"a.alloy": []byte(`loki.relabel "r" {
  forward_to = []
  rule {
    source_labels = ["producer"]
    regex         = "smhub|camera"
    action        = "keep"
  }
  rule {
    source_labels = ["producer", "name"]
    regex         = "camera;(.+)"
    target_label  = "x"
  }
}
`)}), "loki.relabel.r")
	want := []map[string]string{{"name": "test", "producer": "smhub"}, {"name": "test", "producer": "smhub"},
		{"name": "test", "producer": "camera"}}
	if got := ruleSets(c.Rules); !reflect.DeepEqual(got, want) {
		t.Fatal(got)
	}
}

func TestCompareEntries(t *testing.T) {
	e := func(ts, line string) Entry { return Entry{Timestamp: "2026-01-01T00:00:0" + ts + "Z", Line: line} }
	old := []Entry{e("1", "a"), e("2", "b"), e("3", "c"), e("4", "d")}
	if c := compareEntries(old, old, 4, false); !c.Matched {
		t.Fatal(c)
	}
	// Edges outside the common time do not count, a hole inside it does.
	if c := compareEntries(old, []Entry{e("2", "b"), e("3", "c"), e("4", "d"), e("5", "x")}, 1, true); !c.Matched || c.Compared != 1 {
		t.Fatal(c)
	}
	for _, c := range []Comparison{
		compareEntries(old, old[:3], 1, false),
		compareEntries(old, append(old[:4:4], e("4", "d")), 1, false),
		compareEntries(old, []Entry{old[0], old[1], old[3]}, 1, true),
		compareEntries(old, old, 5, false),
		compareEntries(nil, nil, 1, true),
	} {
		if c.Matched || c.Reason == "" {
			t.Error(c)
		}
	}
}

// compareWith runs the comparison of a source; mutate breaks the new files first.
func compareWith(t *testing.T, id, text string, mutate func(map[string][]byte, *rawScheme)) rawResult {
	t.Helper()
	alloy := realAlloy(t)
	d := newDryRunner(alloy, 0)
	config := map[string][]byte{"a.alloy": []byte(text)}
	s, err := buildRaw(config, id)
	if err != nil {
		t.Fatal(err)
	}
	changed := changedConfig(config, s)
	if mutate != nil {
		mutate(changed, s)
	}
	if err := (&saver{alloy: alloy}).validate(changed); err != nil {
		t.Fatal(err)
	}
	c, stats, err := d.compareRaw(context.Background(), config, changed, s)
	if err != nil {
		t.Fatal(err)
	}
	return rawResult{Comparison: c, Notes: s.notes, runStats: stats}
}

func TestRawCompareAlloy(t *testing.T) {
	// The syslog source ignores drop rules, so every message of both listeners arrives.
	for id, want := range map[string]int{"loki.source.syslog.net": 8, "loki.source.syslog.bare": 3, "loki.source.api.push": 2} {
		c := compareWith(t, id, rawCases()[id], nil).Comparison
		if !c.Matched || c.Old != want || c.New != want {
			t.Errorf("%s: %+v", id, c)
		}
	}
}

func TestRawCompareCatchesAlloy(t *testing.T) {
	replace := func(old, new string) func(map[string][]byte, *rawScheme) {
		return func(files map[string][]byte, s *rawScheme) {
			text := string(files[s.newFile])
			if !strings.Contains(text, old) {
				t.Fatal("nothing to break")
			}
			files[s.newFile] = []byte(strings.Replace(text, old, new, 1))
		}
	}
	// Without the marker the entries without labels are lost.
	c := compareWith(t, "loki.source.syslog.bare", rawBare, replace(`target_label = "alloy_raw_marker"`, `target_label = "raw_off"`)).Comparison
	if c.Matched || c.New != 0 || !strings.Contains(c.Reason, "missing") {
		t.Errorf("%+v", c)
	}
	// Without the strip rule the raw labels reach the old receivers.
	c = compareWith(t, "loki.source.syslog.net", rawSyslog, replace(`regex  = "raw_.*"`, `regex  = "nothing"`)).Comparison
	if c.Matched || !strings.Contains(c.Reason, "raw_message_") {
		t.Errorf("%+v", c)
	}
	// The rules of a push source see the labels of the client, so these are copied first.
	c = compareWith(t, "loki.source.api.push", rawPush, replace(`regex  = "raw_.*"`, `regex  = "nothing"`)).Comparison
	if c.Matched || !strings.Contains(c.Reason, "raw_job") {
		t.Errorf("%+v", c)
	}
}

// Without a journal (Windows) there are no entries, and that is a failure.
func TestRawCompareJournalAlloy(t *testing.T) {
	if _, err := os.Stat("/var/log/journal"); err == nil {
		t.Skip("the journal of this system would be read")
	}
	c := compareWith(t, "loki.source.journal.j", rawCases()["loki.source.journal.j"], nil).Comparison
	if c.Matched || !strings.Contains(c.Reason, "too few") {
		t.Errorf("%+v", c)
	}
}

func postRaw(t *testing.T, dir, id string) (int, rawResult, string) {
	t.Helper()
	alloy := realAlloy(t)
	h := handler(&saver{configDir: dir, alloy: alloy}, newDryRunner(alloy, 0))
	r := httptest.NewRequest(http.MethodPost, "/api/raw/compare", strings.NewReader(`{"source":"`+id+`"}`))
	r.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	var result rawResult
	_ = json.Unmarshal(w.Body.Bytes(), &result)
	return w.Code, result, w.Body.String()
}

func TestRawEndpointAlloy(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, "a.alloy")
	if err := os.WriteFile(file, []byte(rawSyslog), 0o644); err != nil {
		t.Fatal(err)
	}
	code, got, body := postRaw(t, dir, "loki.source.syslog.net")
	if code != http.StatusOK || !got.Comparison.Matched || len(got.Files) != 2 ||
		got.Files[0].Name != "raw.syslog.net.alloy" || got.Files[0].Base != "" || got.Files[1].Base != hashOf([]byte(rawSyslog)) {
		t.Fatal(code, body)
	}
	// Nothing is saved.
	files, err := readDir(dir)
	if err != nil || len(files) != 1 || string(files["a.alloy"]) != rawSyslog {
		t.Fatal(err, files)
	}
}

// The sources of real files. The journal has entries only where there is one.
func TestRawRealConfig(t *testing.T) {
	dir := os.Getenv("ALLOY_CONFIG_DIR")
	if dir == "" {
		t.Skip("ALLOY_CONFIG_DIR not set")
	}
	config, err := readDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range parseFiles(config) {
		for _, c := range f.Components {
			if _, ok := rawKinds[c.Name]; !ok {
				continue
			}
			s, err := buildRaw(config, c.ID)
			if err != nil {
				t.Fatal(c.ID, err)
			}
			restored, err := removeRaw(changedConfig(config, s), c.ID)
			if err != nil || len(restored) != len(s.changed)-1 {
				t.Fatal(c.ID, err)
			}
			for name, data := range restored {
				if !bytes.Equal(data, config[name]) {
					t.Error(c.ID, "not restored:", name)
				}
			}
			code, got, body := postRaw(t, dir, c.ID)
			t.Logf("%s: %d %+v %v", c.ID, code, got.Comparison, got.Notes)
			if code != http.StatusOK {
				t.Error(c.ID, body)
			} else if c.Name != journalSource && !got.Comparison.Matched {
				t.Error(c.ID, got.Comparison.Reason)
			}
		}
	}
}
