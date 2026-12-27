package main

import (
	"encoding/json"
	"fmt"
	"maps"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
)

const pathConfig = `loki.process "end" {
  forward_to = []
  stage.static_labels {
    values = { a = "b" }
  }
}

loki.relabel "next" {
  forward_to = [loki.process.end.receiver]
  rule {
    action        = "drop"
    source_labels = ["app"]
    regex         = "noisy"
  }
  rule {
    target_label = "seen"
    replacement  = "yes"
  }
}

loki.relabel "shared" {
  forward_to = []
  rule {
    action        = "drop"
    source_labels = ["app"]
    regex         = "quiet"
  }
  rule {
    source_labels = ["__from"]
    target_label  = "from"
  }
}

loki.source.api "in" {
  relabel_rules = loki.relabel.shared.rules
  forward_to    = [loki.relabel.next.receiver]
}

loki.source.syslog "in" {
  relabel_rules = loki.relabel.shared.rules
  forward_to    = [loki.process.end.receiver]
}

loki.source.file "in" {
  targets    = []
  forward_to = [loki.relabel.next.receiver]
}

loki.secretfilter "in" {
  forward_to = [loki.process.end.receiver]
}
`

const (
	apiID    = "loki.source.api.in"
	syslogID = "loki.source.syslog.in"
)

func newPathEnv(t *testing.T, sources ...string) *debugEnv {
	e := newDebugEnv(t)
	e.write(e.config, pathConfig)
	e.write(e.running, pathConfig)
	e.alloy.sources = map[string]*fakeStream{}
	for _, id := range sources {
		e.alloy.sources[id] = &fakeStream{chunks: make(chan string), gone: make(chan struct{})}
	}
	return e
}

func (e *debugEnv) startPath() {
	e.alloy.mu.Lock()
	e.alloy.chunks, e.alloy.gone = make(chan string), make(chan struct{})
	e.alloy.mu.Unlock()
	if code, body := e.do("POST", "recording", `{"component":"loki.process.end"}`); code != http.StatusOK {
		e.t.Fatalf("start: %d %s", code, body)
	}
}

func (e *debugEnv) sendSource(id string, messages ...string) {
	for _, m := range messages {
		select {
		case e.alloy.sources[id].chunks <- m + "|;|":
		case <-time.After(5 * time.Second):
			e.t.Fatal("the source stream is not read")
		}
	}
}

func instant(n int) string {
	return time.Date(2026, 1, 2, 3, 4, 5, n, time.UTC).Format(time.RFC3339Nano)
}

func goLabels(labels map[string]string) string {
	pairs := []string{}
	for _, name := range slices.Sorted(maps.Keys(labels)) {
		pairs = append(pairs, name+"="+strconv.Quote(labels[name]))
	}
	return "{" + strings.Join(pairs, ", ") + "}"
}

// sourceText is a message as the patched Alloy prints it; a nil mapped: dropped.
func sourceText(n int, line string, original, mapped map[string]string) string {
	result := "  - Dropped:  by relabel rules"
	if mapped != nil {
		result = "  - Mapped:   " + goLabels(mapped)
	}
	return fmt.Sprintf("[IN] New Log: TS=%q\n  Message: %q\n  Labels:\n%s\n  - Original: %s\n",
		instant(n), line, result, goLabels(original))
}

// input is the first step message of a line.
func input(id, n int, line string, labels map[string]string) string {
	data, _ := json.Marshal(map[string]any{
		"gen": 1, "id": id, "n": 0, "stage": "0", "time": instant(n), "line": line, "labels": labels,
	})
	return strings.ReplaceAll(string(data), "|;|", `|\u003b|`) // as patch 4 does
}

type labels = map[string]string

// web is an entry of loki.source.api which arrives, and what it is at the stages.
func web(app string) (original, mapped, end labels) {
	original = labels{"app": app, "__from": "x"}
	mapped = labels{"app": app, "from": "x"}
	end = labels{"app": app, "from": "x", "seen": "yes"}
	return
}

func (e *debugEnv) entries(count int) []recordEntry {
	e.t.Helper()
	return e.until(func(s recordState) bool { return len(s.Entries) == count }).Entries
}

func (e *debugEnv) lineRules(id uint64) []ruleStep {
	e.t.Helper()
	code, body := e.do("GET", "lines/"+strconv.FormatUint(id, 10), "")
	var line struct {
		Messages []json.RawMessage
		Rules    []ruleStep
	}
	if code != http.StatusOK || json.Unmarshal(body, &line) != nil || line.Messages == nil {
		e.t.Fatalf("line: %d %s", code, body)
	}
	return line.Rules
}

func TestDebugPath(t *testing.T) {
	p := buildPath(map[string][]byte{"a.alloy": []byte(pathConfig)}, "loki.process.end")
	chains := fmt.Sprint(p.Chains)
	if want := "[[loki.source.api.in loki.relabel.next] [loki.source.syslog.in]]"; chains != want {
		t.Fatalf("chains %s", chains)
	}
	if fmt.Sprint(p.Ends) != "[loki.source.file.in loki.secretfilter.in]" || fmt.Sprint(p.Sources) != "[loki.source.api.in loki.source.syslog.in]" {
		t.Fatalf("path %+v", p)
	}
	if len(p.Components) != 3 || p.Components[0].RulesOf != "loki.relabel.shared" || len(p.Components[0].Rules) != 2 ||
		p.Components[2].Component != "loki.relabel.next" || p.Components[2].RulesOf != "" {
		t.Fatalf("components %+v", p.Components)
	}
	if _, ok := p.watched["loki.relabel.shared"]; !ok {
		t.Fatal("the rules of a source are not watched")
	}

	outside := strings.Replace(pathConfig, `regex         = "quiet"`, `regex         = local.file.x.content`, 1)
	p = buildPath(map[string][]byte{"a.alloy": []byte(outside)}, "loki.process.end")
	if p.Components[0].Unknown != 1 || p.Components[0].Error == "" || p.Components[2].Unknown != 0 {
		t.Fatalf("components %+v", p.Components)
	}
	// The rest of the chain goes on from what the source forwarded.
	original, mapped, end := web("web")
	m, err := parseSourceMessage(sourceText(1, "x", original, mapped))
	if err != nil {
		t.Fatal(err)
	}
	if f := followChain(p.chains[0], m); f.differs || !maps.Equal(f.end, end) || len(f.steps) != 2 {
		t.Fatalf("followed %+v", f)
	}
}

func TestDebugSourceMessage(t *testing.T) {
	line := "a |;| \"b\" \\ \n c"
	text := sourceText(7, line, labels{"a": "|;|", "b": `"}`}, labels{})
	syslog := strings.Replace(text, "New Log: ", `New Log: Format="rfc5424" `, 1)
	stream := []byte(text + "|;|" + syslog + "|;|")
	for _, want := range []string{text, syslog} {
		advance, token, _ := splitSourceMessages(stream, false)
		if string(token) != want {
			t.Fatalf("token %q", token)
		}
		m, err := parseSourceMessage(string(token))
		if err != nil || m.line != line || m.original["a"] != "|;|" || m.original["b"] != `"}` || m.dropped || len(m.mapped) != 0 ||
			m.at%1e9 != 7 {
			t.Fatalf("%v %+v", err, m)
		}
		stream = stream[advance:]
	}
	if advance, token, _ := splitSourceMessages([]byte(text[:40]), false); advance != 0 || token != nil {
		t.Fatal("a part of a message")
	}
	if _, err := parseSourceMessage("[IN]: something secret"); err == nil || strings.Contains(err.Error(), "secret") {
		t.Fatal(err)
	}
}

func TestRecordPath(t *testing.T) {
	e := newPathEnv(t, apiID, syslogID)
	e.startPath()
	s := e.state(0)
	if s.Path == nil || len(s.Path.Chains) != 2 || s.SourceErrors != nil {
		t.Fatalf("state %+v", s)
	}
	if after := e.state(1); after.Path != nil {
		t.Fatal("the path again")
	}

	original, mapped, end := web("web")
	// The source before the steps, then after them.
	e.sendSource(apiID, sourceText(1, "first |;| line", original, mapped))
	a := e.entries(1)[0]
	if a.Arrived || a.Source != apiID || a.Dropped != nil || a.Differs || a.Line != "first |;| line" || a.Steps != 0 {
		t.Fatalf("entry %+v", a)
	}
	e.send(input(1, 1, "first |;| line", end), step(1, 1, "1", ""))
	a = e.until(func(s recordState) bool { return s.Entries[0].Steps == 2 }).Entries[0]
	if !a.Arrived || a.Differs || a.Source != apiID || len(e.entries(1)) != 1 {
		t.Fatalf("joined %+v", a)
	}
	e.send(input(2, 2, "second", end))
	if b := e.entries(2)[1]; !b.Arrived || b.Source != "" {
		t.Fatalf("steps first %+v", b)
	}
	at := e.entries(2)[1].At
	time.Sleep(5 * time.Millisecond)
	e.sendSource(apiID, sourceText(2, "second", original, mapped))
	b := e.until(func(s recordState) bool { return s.Entries[1].Source == apiID }).Entries[1]
	if b.Differs || b.At != at || len(e.entries(2)) != 2 {
		t.Fatalf("source last %+v", b)
	}
	var rules []string
	for _, r := range e.lineRules(b.ID) {
		rules = append(rules, fmt.Sprintf("%s %d %d %t", r.Component, r.Rule, len(r.Labels), r.Dropped))
	}
	if want := "[loki.source.api.in 0 2 false loki.source.api.in 1 2 false loki.source.api.in 2 3 false " +
		"loki.relabel.next 1 2 false loki.relabel.next 2 3 false]"; fmt.Sprint(rules) != want {
		t.Fatalf("rules %v", rules)
	}

	// Equal lines at one instant: by the labels, in either order.
	one, oneMapped, oneEnd := web("one")
	two, twoMapped, twoEnd := web("two")
	e.sendSource(apiID, sourceText(3, "same", one, oneMapped), sourceText(3, "same", two, twoMapped))
	e.entries(4)
	e.send(input(3, 3, "same", twoEnd), input(4, 3, "same", oneEnd))
	s = e.until(func(s recordState) bool { return s.Entries[2].Arrived && s.Entries[3].Arrived })
	if len(s.Entries) != 4 || s.Entries[2].Differs || s.Entries[3].Differs {
		t.Fatalf("equal lines %+v", s.Entries[2:])
	}
	if first := e.lineRules(s.Entries[2].ID)[0].Labels["app"]; first != "one" {
		t.Fatal(first)
	}

	// A drop by a rule of loki.relabel and one which the source reports.
	noisy, noisyMapped, _ := web("noisy")
	quiet := labels{"app": "quiet"}
	e.sendSource(apiID, sourceText(4, "noise", noisy, noisyMapped), sourceText(5, "quiet", quiet, nil))
	s = e.until(func(s recordState) bool { return len(s.Entries) == 6 })
	n, q := s.Entries[4], s.Entries[5]
	if n.Arrived || n.Differs || n.Dropped == nil || *n.Dropped != (ruleRef{"loki.relabel.next", 1}) ||
		q.Differs || q.Dropped == nil || *q.Dropped != (ruleRef{apiID, 1}) {
		t.Fatalf("dropped %+v %+v", n, q)
	}
	if rules := e.lineRules(q.ID); len(rules) != 2 || !rules[1].Dropped {
		t.Fatalf("rules %+v", rules)
	}

	// The syslog source forwards what its rules drop.
	e.sendSource(syslogID, sourceText(6, "kept anyway", quiet, quiet))
	e.entries(7)
	e.send(input(7, 6, "kept anyway", quiet))
	k := e.until(func(s recordState) bool { return s.Entries[6].Arrived }).Entries[6]
	if k.Source != syslogID || k.Dropped != nil || k.Differs {
		t.Fatalf("syslog %+v", k)
	}
	if rules := e.lineRules(k.ID); len(rules) != 2 || !rules[1].Dropped {
		t.Fatalf("rules %+v", rules)
	}

	// Differences: at the source, at the stages, and a line which arrives although a rule drops it.
	e.sendSource(apiID, sourceText(7, "source differs", original, labels{"app": "web"}),
		sourceText(8, "end differs", original, mapped), sourceText(9, "arrives", noisy, noisyMapped))
	e.entries(10)
	e.send(input(8, 8, "end differs", mapped), input(9, 9, "arrives", noisyMapped))
	s = e.until(func(s recordState) bool { return s.Entries[9].Arrived })
	for _, i := range []int{7, 8, 9} {
		if x := s.Entries[i]; !x.Differs || x.Dropped != nil || x.NoRules {
			t.Fatalf("differs %d %+v", i, x)
		}
	}

	// The raw push route applies no rules.
	fixed := labels{"__from": "x"}
	e.sendSource(apiID, sourceText(10, "raw", fixed, fixed))
	r := e.entries(11)[10]
	if !r.NoRules || r.Differs || r.Dropped != nil {
		t.Fatalf("raw %+v", r)
	}
	if rules := e.lineRules(r.ID); len(rules) != 3 || rules[1].Component != "loki.relabel.next" {
		t.Fatalf("rules %+v", rules)
	}

	// Lines without steps are left alone by a loss and by the breakpoint.
	if code, body := e.do("PUT", "breakpoint", `{"breakpoint":{"stage":"1","when":"dropped"}}`); code != http.StatusOK {
		t.Fatalf("%d %s", code, body)
	}
	e.send(`{"lost":1}`)
	s = e.until(func(s recordState) bool { return s.Lost == 1 })
	if s.Entries[4].Incomplete || s.Entries[10].Incomplete {
		t.Fatalf("lost %+v", s.Entries)
	}
	e.do("DELETE", "recording", "")
	e.closed()
	for _, id := range []string{apiID, syslogID} {
		select {
		case <-e.alloy.sources[id].gone:
		case <-time.After(5 * time.Second):
			t.Fatal("the source stream is still open")
		}
	}
	e.rec.mu.Lock()
	e.rec.settle = 0
	e.rec.mu.Unlock()
	if s = e.state(0); s.SourceErrors != nil || s.Entries[4].BP || s.Reason != "" {
		t.Fatalf("after stop %+v", s)
	}
}

func TestRecordSourceRefused(t *testing.T) {
	e := newPathEnv(t, apiID)
	e.startPath()
	s := e.state(0)
	if !s.Running || len(s.SourceErrors) != 1 || s.SourceErrors[0].Component != syslogID ||
		!strings.Contains(s.SourceErrors[0].Error, "component not found") {
		t.Fatalf("state %+v", s)
	}
	// Its end does not end the recording.
	close(e.alloy.sources[apiID].chunks)
	s = e.until(func(s recordState) bool { return len(s.SourceErrors) == 2 })
	if !s.Running {
		t.Fatalf("state %+v", s)
	}
}

func TestRecordPathEviction(t *testing.T) {
	e := newPathEnv(t, apiID, syslogID)
	original, mapped, end := web("web")
	e.rec.maxBytes = 2*len(sourceText(1, "a", original, mapped)) + 10
	e.startPath()
	e.sendSource(apiID, sourceText(1, "a", original, mapped), sourceText(2, "b", original, mapped),
		sourceText(3, "c", original, mapped))
	s := e.until(func(s recordState) bool { return s.Oldest == 2 })
	// The steps of an evicted source message begin a line of their own.
	e.send(input(1, 1, "a", end))
	s = e.until(func(s recordState) bool { return len(s.Entries) > 0 && s.Entries[len(s.Entries)-1].Arrived })
	if last := s.Entries[len(s.Entries)-1]; last.Source != "" || last.ID != 4 {
		t.Fatalf("%+v", s.Entries)
	}
}

func TestRecordPathChanged(t *testing.T) {
	for name, changed := range map[string]string{
		"rule of the chain":  strings.Replace(pathConfig, `"noisy"`, `"loud"`, 1),
		"rule of the source": strings.Replace(pathConfig, `"quiet"`, `"loud"`, 1),
		"new source":         pathConfig + "loki.source.journal \"j\" {\n  forward_to = [loki.process.end.receiver]\n}\n",
	} {
		t.Run(name, func(t *testing.T) {
			e := newPathEnv(t, apiID, syslogID)
			e.startPath()
			if s := e.state(0); !s.Running {
				t.Fatalf("%+v", s)
			}
			e.write(e.running, changed)
			if s := e.state(0); s.Running || s.Reason != endReloaded {
				t.Fatalf("%+v", s)
			}
			e.closed()
		})
	}
}
