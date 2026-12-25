package main

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

const process = `loki.process "s" {
  forward_to = [loki.write.default.receiver]

  stage.json {
    expressions = {level = "", msg = "", n = ""}
  }
  stage.labels {
    values = {level = ""}
  }
  stage.match {
    selector = "{level=\"error\"}"
    stage.static_labels {
      values = {bad = "yes"}
    }
    stage.match {
      selector = "{job=\"other\"}"
      stage.output {
        source = "level"
      }
    }
  }
  stage.limit {
    rate  = 1
    burst = 1
  }
  stage.multiline {
    firstline     = "^"
    max_wait_time = "1m"
  }
  stage.timestamp {
    source = "n"
    format = "Unix"
  }
  stage.output {
    source = "msg"
  }
  stage.drop {
    expression = "boom"
  }
  stage.pack {
    labels = ["level"]
  }
}
`

func TestProcessStages(t *testing.T) {
	stages, err := processStages(process)
	if err != nil {
		t.Fatal(err)
	}
	var steps []*StageStep
	all := level(stages, func(s string) string { return s }, &steps, nil)
	if len(all) != 9 || len(stages[2].children) != 2 || len(stages[2].children[1].children) != 1 {
		t.Fatal(len(all))
	}
	config := stagesConfig(all, "127.0.0.1", "1")
	for _, not := range []string{"forward_to = [loki.write", "stage.limit", `"1m"`} {
		if strings.Contains(config, not) {
			t.Error("has", not)
		}
	}
	if strings.Count(config, `listen_address = "127.0.0.1"`) != 2 || !strings.Contains(config, `max_wait_time = "100ms"`) {
		t.Error(config)
	}
}

func TestProcessStagesRefuse(t *testing.T) {
	in := func(stage string) string { return "loki.process \"s\" {\n forward_to = []\n " + stage + "\n}" }
	for src, want := range map[string]string{
		`loki.relabel "s" {}`:   "one loki.process",
		process + "logging {}":  "one loki.process",
		"loki.process \"s\" {":  "cannot be parsed",
		in(`stage.drop "x" {}`): "has no label",
		in(`stage.match { selector = "{a=\"b\"}"` + "\n stage.output { source = local.file.x.content }\n}"): "refers to local.file.x.content",
		in(`stage.output { source = "__dr_x" }`):                                                            "used by the dry run",
		in(strings.Repeat("stage.cri {}\n", maxStages+1)):                                                   "more than 1000 stages",
	} {
		if _, err := processStages(src); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%q: %v, want %q", src, err, want)
		}
	}
	d := newDryRunner("missing", 0)
	for _, labels := range []map[string]string{{"__a": "1"}, {"a-b": "1"}, {}} {
		if _, err := d.stages(context.Background(), process, "x", labels); err == nil || !strings.Contains(err.Error(), "label") {
			t.Error(labels, err)
		}
	}
}

func TestParseStream(t *testing.T) {
	line := "a, labels: {x=\"1\"}, structured_metadata: {}|;|[OUT]: b\nc"
	message := `timestamp: T, entry: ` + line + `, labels: {a=", labels: {", b="q\"\n"}, structured_metadata: {"k":", structured_metadata: "}`
	in, out := parseStream("[IN]: " + message + "|;|")
	if in == nil || out != nil || in.Line != line || in.Labels["b"] != "q\"\n" || in.Labels["a"] != ", labels: {" || in.Metadata["k"] == "" {
		t.Fatalf("%+v %+v", in, out)
	}
	if _, out = parseStream("[IN]: " + message + "|;|[OUT]: " + message + "|;|"); out == nil || out.Line != line {
		t.Fatalf("%+v", out)
	}
	if in, _ = parseStream("[IN]: " + message[:len(message)-3]); in != nil {
		t.Fatal("a part of a message")
	}
}

func dryStages(t *testing.T, component, line string, labels map[string]string) stagesResult {
	t.Helper()
	d := newDryRunner(realAlloy(t), 0)
	d.batch = 5
	got, err := d.stages(context.Background(), component, line, labels)
	if err != nil {
		t.Fatal(err)
	}
	return got
}

func TestDryRunStagesAlloy(t *testing.T) {
	line := `{"level":"error","msg":"disk, labels: {|;| <full>","n":"1700000000"}`
	got := dryStages(t, process, line, map[string]string{"job": "x"})
	text, _ := json.Marshal(got)
	if got.Input == nil || got.Input.Line != line || len(got.Steps) != 9 {
		t.Fatal(string(text))
	}
	s := got.Steps
	// The stages are tried in several runs of Alloy: only stage.timestamp may change the time.
	if s[4].Timestamp != got.Input.Timestamp || s[2].Steps[0].Timestamp != got.Input.Timestamp {
		t.Error("timestamp of another run", got.Input.Timestamp, s[4].Timestamp, s[2].Steps[0].Timestamp)
	}
	match := s[2]
	switch {
	case s[0].Extracted["msg"] != "disk, labels: {|;| <full>" || s[0].Labels["level"] != "" || len(s[0].Metadata) != 0:
		t.Error("json")
	// The probe must not move a label that has the name of an extracted value.
	case s[1].Labels["level"] != "error" || s[1].Labels["job"] != "x":
		t.Error("labels")
	case match.Labels["bad"] != "yes" || len(match.Steps) != 2 || match.Unmatched:
		t.Error("match")
	case !match.Steps[1].Unmatched || match.Steps[1].Steps != nil || match.Steps[1].Line != line:
		t.Error("nested match")
	case s[3].Unchecked == "" || s[4].Line != line:
		t.Error("limit, multiline")
	case !strings.HasPrefix(s[5].Timestamp, "2023-11-1") || s[6].Line != "disk, labels: {|;| <full>":
		t.Error("timestamp, output")
	case s[7].Dropped || !strings.Contains(s[8].Line, `"level":"error"`) || s[8].Labels["level"] != "":
		t.Error("drop, pack")
	}
	if t.Failed() || got.DurationMs == 0 {
		t.Log(string(text))
	}
}

func TestDryRunStagesDrop(t *testing.T) {
	component := `loki.process "s" {
  stage.match {
    selector = "{job=\"x\"}"
    stage.static_labels {
      values = {a = "1"}
    }
    stage.drop {
      expression = "boom"
    }
  }
  stage.static_labels {
    values = {b = "2"}
  }
}`
	got := dryStages(t, component, "boom", map[string]string{"job": "x"})
	text, _ := json.Marshal(got)
	if len(got.Steps) != 1 || !got.Steps[0].Dropped || len(got.Steps[0].Steps) != 2 || !got.Steps[0].Steps[1].Dropped {
		t.Fatal(string(text))
	}
	got = dryStages(t, `loki.process "s" {
  stage.match {
    selector = "{job=\"x\"} |= \"boom\""
    action   = "drop"
  }
}`, "boom", map[string]string{"job": "x"})
	if len(got.Steps) != 1 || !got.Steps[0].Dropped {
		t.Fatal(got.Steps)
	}
	// An empty line.
	got = dryStages(t, "loki.process \"s\" {\n stage.cri {}\n}", "", map[string]string{"job": "x"})
	if len(got.Steps) != 1 || got.Steps[0].Dropped {
		t.Fatal(got.Steps)
	}
}

func TestDryRunStagesRequest(t *testing.T) {
	d := newDryRunner("missing", 0)
	d.mu.Lock()
	r := httptest.NewRequest("POST", "/api/dryrun/stages", strings.NewReader(`{"component":"loki.process \"s\" {\n stage.cri {}\n}","labels":{"a":"b"}}`))
	r.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	d.serveStages(w, r)
	if w.Code != 409 {
		t.Error(w.Code, w.Body)
	}
}

// TestDryRunStagesReal runs every loki.process of a config folder: ALLOY_CONFIG_DIR=<folder>. DRYRUN_LINE and DRYRUN_LABELS
// (JSON) give the input.
func TestDryRunStagesReal(t *testing.T) {
	dir := os.Getenv("ALLOY_CONFIG_DIR")
	if dir == "" {
		t.Skip("ALLOY_CONFIG_DIR not set")
	}
	paths, _ := filepath.Glob(filepath.Join(dir, "*.alloy"))
	labels := map[string]string{}
	if v := os.Getenv("DRYRUN_LABELS"); v != "" {
		if err := json.Unmarshal([]byte(v), &labels); err != nil {
			t.Fatal(err)
		}
	}
	config, err := readDir(dir)
	if err != nil || len(paths) == 0 {
		t.Fatal("no files", err)
	}
	for _, f := range parseFiles(config) {
		for _, c := range f.Components {
			if c.Name != "loki.process" {
				continue
			}
			d := newDryRunner(realAlloy(t), 0)
			if n, err := strconv.Atoi(os.Getenv("DRYRUN_BATCH")); err == nil {
				d.batch = n
			}
			if v := os.Getenv("DRYRUN_GOMEMLIMIT"); v != "" {
				d.goMemLimit = v
			}
			got, err := d.stages(context.Background(), f.Source[c.Start:c.End], os.Getenv("DRYRUN_LINE"), labels)
			if err != nil {
				t.Fatal(c.ID, err)
			}
			t.Logf("%s: %d steps, %d ms, peak %d MiB", c.ID, len(got.Steps), got.DurationMs, got.PeakRSS>>20)
			if os.Getenv("DRYRUN_SHOW") != "" {
				text, _ := json.MarshalIndent(got.Steps, "", " ")
				t.Log(string(text))
			}
		}
	}
}
