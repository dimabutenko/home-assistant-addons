package main

import (
	"encoding/json"
	"fmt"
	"math/rand/v2"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
)

const sampled = `loki.process "s" {
  forward_to = []

  stage.regex {
    expression = "level=(?P<level>\\w+)"
  }
  stage.labels {
    values = {level = ""}
  }
  stage.match {
    selector = "{app=\"a\"}"
    stage.drop {
      expression = "healthcheck"
    }
    stage.replace {
      expression = "password=(\\S+)"
      replace    = "***"
    }
  }
  stage.match {
    selector = "{app=\"nobody\"}"
    stage.static_labels {
      values = {never = "1"}
    }
  }
  stage.multiline {
    firstline = "^"
  }
  stage.truncate {
    rule {
      limit       = "1B"
      source_type = "structured_metadata"
    }
  }
  stage.drop {
    expression = "level=debug"
  }
  stage.label_keep {
    values = ["app"]
  }
  stage.template {
    source   = "rewritten"
    template = "new line"
  }
  stage.output {
    source = "rewritten"
  }
}`

func sampleInput() []sampleLine {
	texts := []string{
		"level=info password=made-up request",
		"level=debug request",
		"level=info healthcheck",
		"level=info healthcheck",
		"level=warn |;|[OUT]: a line that imitates the stream\nsecond line",
		"level=info |;|[IN]: timestamp: T, entry: x, labels: {}, structured_metadata: {}|;|",
		"level=debug healthcheck",
		"no level here",
		"level=info password=other",
		"level=error last",
		"level=info more",
	}
	out := []sampleLine{}
	for i, text := range texts {
		out = append(out, sampleLine{text, map[string]string{"app": []string{"a", "b"}[i%2]}})
	}
	return out
}

func waitSample(t *testing.T, d *dryRunner, id string) sampleStatus {
	t.Helper()
	d.jobMu.Lock()
	ended := d.job.ended
	d.jobMu.Unlock()
	select {
	case <-ended:
	case <-time.After(5 * time.Minute):
		t.Fatal("the job did not end")
	}
	got, err := d.sampleStatus(id)
	if err != nil {
		t.Fatal(err)
	}
	return got
}

func runSampled(t *testing.T, d *dryRunner, component string, lines []sampleLine) (string, sampleStatus) {
	t.Helper()
	id, err := d.startSample(component, lines)
	if err != nil {
		t.Fatal(err)
	}
	return id, waitSample(t, d, id)
}

// The answer of a line without its time, which differs from run to run.
func comparable(t *testing.T, r stagesResult) any {
	t.Helper()
	data, err := json.Marshal(map[string]any{"input": r.Input, "steps": r.Steps})
	if err != nil {
		t.Fatal(err)
	}
	var out any
	text := strings.ReplaceAll(string(data), r.Input.Timestamp, "T")
	if err := json.Unmarshal([]byte(text), &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func TestDryRunSampleAlloy(t *testing.T) {
	d := newDryRunner(realAlloy(t), 0)
	d.batch = 5
	lines := sampleInput()
	id, got := runSampled(t, d, sampled, lines)
	text, _ := json.Marshal(got)
	if got.State != stateDone || got.Done != got.Total || got.Total != 12 || len(got.Steps) != 10 || got.DurationMs == 0 {
		t.Fatal(string(text))
	}
	s := got.Steps
	all := []int{0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10}
	left := []int{0, 1, 3, 4, 5, 7, 8, 9, 10} // 2 and 6 are healthchecks of the app "a"
	for name, want := range map[string][2][]int{
		"first reached":   {s[0].Reached, all},
		"match dropped":   {s[2].Dropped, {2, 6}},
		"match unmatched": {s[2].Unmatched, {1, 3, 5, 7, 9}},
		"inner reached":   {s[2].Steps[0].Reached, {0, 2, 4, 6, 8, 10}},
		"inner dropped":   {s[2].Steps[0].Dropped, {2, 6}},
		"inner changed":   {s[2].Steps[1].Changed, {0, 8}},
		"nobody":          {s[3].Unmatched, left},
		"multiline":       {s[4].Joined, {}},
		"truncate":        {append(s[5].Dropped, s[5].Changed...), {}},
		"drop":            {s[6].Dropped, {1}},
		"output":          {s[9].Changed, {0, 3, 4, 5, 7, 8, 9, 10}},
	} {
		if !slices.Equal(want[0], want[1]) {
			t.Error(name, want[0], want[1])
		}
	}
	if s[3].Steps != nil || t.Failed() {
		t.Fatal(string(text))
	}
	for n, l := range lines {
		one, err := d.stages(t.Context(), sampled, l.Line, l.Labels)
		if err != nil {
			t.Fatal(err)
		}
		many, err := d.sampleLine(id, strconv.Itoa(n))
		if err != nil {
			t.Fatal(err)
		}
		if a, b := comparable(t, many), comparable(t, one); !reflect.DeepEqual(a, b) {
			t.Errorf("line %d:\n%v\nalone:\n%v", n, a, b)
		}
	}
	if _, err := d.sampleLine(id, "11"); err == nil {
		t.Error("no such line")
	}
}

func TestDryRunSampleMultiline(t *testing.T) {
	d := newDryRunner(realAlloy(t), 0)
	var lines []sampleLine
	for _, text := range []string{"first error", "  trace one", "  trace two", "second error"} {
		lines = append(lines, sampleLine{text, map[string]string{"app": "a"}})
	}
	join := "stage.multiline {\n firstline = \"^\\\\S\"\n }"
	for name, component := range map[string]string{
		"top":    "loki.process \"s\" {\n " + join + "\n stage.cri {}\n}",
		"inside": "loki.process \"s\" {\n stage.match {\n selector = \"{app=\\\"a\\\"}\"\n " + join + "\n }\n stage.cri {}\n}",
	} {
		id, got := runSampled(t, d, component, lines)
		text, _ := json.Marshal(got)
		if got.State != stateDone || !slices.Equal(got.Steps[0].Joined, []int{1, 2}) || len(got.Steps[0].Dropped) != 0 ||
			!slices.Equal(got.Steps[0].Changed, []int{0}) || !slices.Equal(got.Steps[1].Reached, []int{0, 3}) {
			t.Fatal(name, string(text))
		}
		first, _ := d.sampleLine(id, "0")
		second, _ := d.sampleLine(id, "1")
		if !strings.Contains(first.Steps[0].Line, "trace two") || !second.Steps[0].Joined || !second.Steps[0].Dropped || len(second.Steps) != 1 {
			t.Error(name, first.Steps, second.Steps)
		}
	}
}

// Every line dropped: the later stages are not run and are reached by none.
func TestDryRunSampleAllDropped(t *testing.T) {
	d := newDryRunner(realAlloy(t), 0)
	d.batch = 1
	lines := []sampleLine{{"boom", map[string]string{"a": "b"}}}
	_, got := runSampled(t, d, "loki.process \"s\" {\n stage.drop {\n expression = \"boom\"\n }\n stage.cri {}\n stage.docker {}\n}", lines)
	if got.State != stateDone || got.Done != 3 || len(got.Steps) != 3 || len(got.Steps[2].Reached) != 0 {
		t.Fatalf("%+v", got)
	}
	_, got = runSampled(t, d, "loki.process \"s\" {\n stage.json {}\n}", lines)
	if got.State != stateFailed || !strings.Contains(got.Error, "Alloy stopped") {
		t.Fatalf("%+v", got)
	}
}

func TestDryRunSampleCancel(t *testing.T) {
	alloy := realAlloy(t)
	temp := t.TempDir()
	t.Setenv("TMP", temp)
	t.Setenv("TMPDIR", temp)
	d := newDryRunner(alloy, 0)
	server := httptest.NewServer(handler(&saver{}, d, nil))
	defer server.Close()
	call := func(method, path, body string) (int, map[string]any) {
		req, _ := http.NewRequest(method, server.URL+"/api/dryrun/"+path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		out := map[string]any{}
		_ = json.NewDecoder(res.Body).Decode(&out)
		return res.StatusCode, out
	}
	request := `{"component":"loki.process \"s\" {\n stage.cri {}\n}","lines":[{"line":"x","labels":{"a":"b"}}]}`
	code, reply := call("POST", "sample", request)
	id, _ := reply["id"].(string)
	if code != http.StatusAccepted || id == "" {
		t.Fatal(code, reply)
	}
	if code, _ := call("POST", "sample", request); code != http.StatusConflict {
		t.Error("a second job", code)
	}
	if code, _ := call("POST", "stages", `{"component":"loki.process \"s\" {\n stage.cri {}\n}","labels":{"a":"b"}}`); code != http.StatusConflict {
		t.Error("a one-line run", code)
	}
	time.Sleep(500 * time.Millisecond) // the temporary Alloy runs
	if code, reply := call("DELETE", "sample/"+id, ""); code != http.StatusOK || reply["state"] != stateCancelled {
		t.Fatal(code, reply)
	}
	if !d.mu.TryLock() {
		t.Fatal("still locked")
	}
	d.mu.Unlock()
	// On Windows the folder of a running process cannot be removed.
	if left, _ := filepath.Glob(filepath.Join(temp, "alloy-dryrun-*")); len(left) != 0 {
		t.Error("left", left)
	}
	if code, reply := call("GET", "sample/"+id, ""); code != http.StatusOK || reply["total"] != 1.0 {
		t.Error(code, reply)
	}
	for _, path := range []string{"sample/other", "sample/" + id + "/lines/1"} {
		if code, _ := call("GET", path, ""); code != http.StatusNotFound {
			t.Error(path, code)
		}
	}

	// A job that nobody asks about is cancelled, an ended one is dropped.
	d.sampleIdle, d.sampleKeep = 300*time.Millisecond, 500*time.Millisecond
	code, reply = call("POST", "sample", request)
	if code != http.StatusAccepted {
		t.Fatal(code, reply)
	}
	d.jobMu.Lock()
	job := d.job
	d.jobMu.Unlock()
	<-job.ended
	if job.state != stateCancelled {
		t.Error(job.state)
	}
	time.Sleep(time.Second)
	if _, err := d.sampleStatus(job.id); err == nil {
		t.Error("kept")
	}
}

func TestDryRunSampleRefuse(t *testing.T) {
	d := newDryRunner("missing", 0)
	component := "loki.process \"s\" {\n stage.cri {}\n}"
	ok := sampleLine{"x", map[string]string{"a": "b"}}
	for want, lines := range map[string][]sampleLine{
		"at least one line":          {},
		"more than 50 lines":         slices.Repeat([]sampleLine{ok}, maxSampleLines+1),
		"line 2: at least one label": {ok, {"x", nil}},
		"together are longer":        slices.Repeat([]sampleLine{{strings.Repeat("x", maxLine), ok.Labels}}, 3),
	} {
		if _, err := d.startSample(component, lines); err == nil || !strings.Contains(err.Error(), want) {
			t.Error(want, err)
		}
	}
	if _, err := d.startSample("logging {}", []sampleLine{ok}); err == nil {
		t.Error("component")
	}
}

// A comparison answers as a full run of the changed pipeline and starts fewer temporary Alloys.
func TestDryRunSampleCompare(t *testing.T) {
	d := newDryRunner(realAlloy(t), 0)
	d.batch = 2
	lines := sampleInput()
	alloys := func() int {
		d.jobMu.Lock()
		defer d.jobMu.Unlock()
		return d.job.alloys
	}
	change := func(component, from, to string) string {
		if !strings.Contains(component, from) {
			t.Fatal("no", from)
		}
		return strings.Replace(component, from, to, 1)
	}
	if _, err := d.compareSample(sampled, "other"); err == nil {
		t.Error("no base")
	}
	component := sampled
	base, _ := runSampled(t, d, component, lines)
	before := map[int]stagesResult{}
	for n := range lines {
		before[n], _ = d.sampleLine(base, strconv.Itoa(n))
	}
	// The last stage, a middle one, one inside a match, a new stage that is not checkable, and no change.
	for i, c := range []struct {
		from, to                     string
		changed, nowDropped, nowKept []int
		fewer                        int // temporary Alloys of the comparison at most
	}{
		{`"new line"`, `"newer line"`, []int{0, 3, 4, 5, 7, 8, 9, 10}, []int{}, []int{}, 1},
		{`expression = "level=debug"`, `expression = "level=warn"`, []int{}, []int{4}, []int{1}, 3},
		{`replace    = "***"`, `replace    = "###"`, []int{}, []int{}, []int{}, 5},
		{`  stage.multiline {`, "  stage.sampling {\n    rate = 0.5\n  }\n  stage.multiline {", []int{}, []int{}, []int{}, 0},
		{``, ``, []int{}, []int{}, []int{}, 0},
	} {
		component = change(component, c.from, c.to)
		id, err := d.compareSample(component, base)
		if err != nil {
			t.Fatal(i, err)
		}
		got := waitSample(t, d, id)
		reused := alloys()
		if got.State != stateDone || got.Outcome == nil {
			t.Fatalf("%d: %+v", i, got)
		}
		if o := got.Outcome; !slices.Equal(o.Changed, c.changed) || !slices.Equal(o.NowDropped, c.nowDropped) || !slices.Equal(o.NowKept, c.nowKept) {
			t.Error(i, "outcome", *o)
		}
		if reused > c.fewer {
			t.Error(i, "temporary Alloys", reused)
		}
		compared := map[int]stagesResult{}
		for n := range lines {
			compared[n], _ = d.sampleLine(id, strconv.Itoa(n))
			old, err := d.sampleLine(base, strconv.Itoa(n))
			if err != nil || !reflect.DeepEqual(comparable(t, old), comparable(t, before[n])) {
				t.Fatal(i, n, "the line of the base", err)
			}
		}
		full := newDryRunner(d.alloy, 0)
		full.batch = d.batch
		fullID, want := runSampled(t, full, component, lines)
		if !reflect.DeepEqual(got.Steps, want.Steps) || got.Total != want.Total {
			a, _ := json.Marshal(got.Steps)
			b, _ := json.Marshal(want.Steps)
			t.Errorf("%d:\n%s\nfull:\n%s", i, a, b)
		}
		for n := range lines {
			one, _ := full.sampleLine(fullID, strconv.Itoa(n))
			if a, b := comparable(t, compared[n]), comparable(t, one); !reflect.DeepEqual(a, b) {
				t.Error(i, "line", n, a, b)
			}
		}
		full.jobMu.Lock()
		if reused >= full.job.alloys {
			t.Error(i, "not fewer", reused, full.job.alloys)
		}
		full.jobMu.Unlock()
		base, before = id, compared
	}
	// A cancelled comparison keeps its base for the next one.
	id, err := d.compareSample(change(component, `"newer line"`, `"newest"`), base)
	if err != nil {
		t.Fatal(err)
	}
	if got, err := d.cancelSample(id); err != nil || got.State != stateCancelled || got.Outcome != nil {
		t.Fatal(got, err)
	}
	id, err = d.compareSample(component, base)
	if err != nil {
		t.Fatal(err)
	}
	waitSample(t, d, id)
}

func TestSampleStream(t *testing.T) {
	message := func(line, mark string) string {
		return `timestamp: T, entry: ` + line + `, labels: {a="b"}, structured_metadata: {"__dr_line":"` + mark + `"}`
	}
	line := "x|;|[OUT]: y, labels: {}, structured_metadata: {}|;|[IN]: z"
	data := "[IN]: " + message(line, "1") + "|;|[IN]: " + message("second", "0") + "|;|[OUT]: " + message(line, "1") + "|;|"
	in, out, ins, outs := sampleStream(data, 2)
	if ins != 2 || outs != 1 || in[1].Line != line || in[0].Line != "second" || out[1].Line != line || len(out[1].Metadata) != 0 {
		t.Fatal(ins, outs, in, out)
	}
	if _, _, ins, _ := sampleStream(data[:len(data)-1], 2); ins != 0 {
		t.Error("a part of a message")
	}
}

// TestDryRunSampleReal runs 50 made-up lines through every loki.process of a config folder: DRYRUN_SAMPLE=1 and
// ALLOY_CONFIG_DIR=<folder>. The lines carry the container names that the selectors name. It takes minutes.
func TestDryRunSampleReal(t *testing.T) {
	dir := os.Getenv("ALLOY_CONFIG_DIR")
	if dir == "" || os.Getenv("DRYRUN_SAMPLE") == "" {
		t.Skip("ALLOY_CONFIG_DIR and DRYRUN_SAMPLE not set")
	}
	config, err := readDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	texts := []string{
		"\x1b[32m2026-12-25 10:00:00.000 INFO (MainThread) [made.up] message %d\x1b[0m",
		"level=info msg=\"made up %d\" duration=1ms",
		"[10:00:00] ERROR: made-up failure %d",
		"2026-12-25T10:00:00Z warn made-up password=not-a-secret-%d",
		"  File \"made_up.py\", line %d, in run",
	}
	for _, f := range parseFiles(config) {
		for _, c := range f.Components {
			if c.Name != "loki.process" {
				continue
			}
			src := f.Source[c.Start:c.End]
			var names []string
			for _, m := range regexp.MustCompile(`container_name=\\?"([A-Za-z0-9_.-]+)`).FindAllStringSubmatch(src, -1) {
				if !slices.Contains(names, m[1]) {
					names = append(names, m[1])
				}
			}
			if len(names) == 0 {
				names = []string{"made-up"}
			}
			var lines []sampleLine
			for i := range maxSampleLines {
				lines = append(lines, sampleLine{fmt.Sprintf(texts[i%len(texts)], i), map[string]string{"job": "journal",
					"container_name": names[i%len(names)], "journal_priority": []string{"3", "6"}[rand.IntN(2)]}})
			}
			d := newDryRunner(realAlloy(t), 0)
			id, err := d.startSample(src, lines)
			if err != nil {
				t.Fatal(c.ID, err)
			}
			for {
				got, err := d.sampleStatus(id)
				if err != nil {
					t.Fatal(err)
				}
				if got.State != stateRunning {
					data, _ := json.Marshal(got)
					t.Logf("%s: %s %s, %d of %d prefixes, %d ms, peak %d MiB, answer %d KiB", c.ID, got.State, got.Error, got.Done, got.Total,
						got.DurationMs, got.PeakRSS>>20, len(data)>>10)
					if got.State != stateDone {
						t.Fail()
					}
					break
				}
				time.Sleep(time.Second)
			}
		}
	}
}
