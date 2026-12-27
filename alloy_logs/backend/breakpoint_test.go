package main

import (
	"bytes"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"slices"
	"strings"
	"testing"
	"time"
)

// 1 replace, 2 match (2.1 match (2.1.1 drop), 2.2 labels), 3 labels
const breakConfig = `loki.process "journal" {
  forward_to = []
  stage.replace { expression = "(x)" }
  stage.match {
    selector = "{a=\"b\"}"
    stage.match {
      selector = "{c=\"d\"}"
      stage.drop { expression = "y" }
    }
    stage.labels { values = {} }
  }
  stage.labels { values = {} }
}
`

func newBreakEnv(t *testing.T) *debugEnv {
	e := newDebugEnv(t)
	e.write(e.config, breakConfig)
	e.write(e.running, breakConfig)
	return e
}

func (e *debugEnv) record(breakpoint string) {
	e.alloy.mu.Lock()
	e.alloy.chunks, e.alloy.gone = make(chan string), make(chan struct{})
	e.alloy.mu.Unlock()
	body := `{"component":"loki.process.journal","breakpoint":` + breakpoint + `}`
	if code, got := e.do("POST", "recording", body); code != http.StatusOK {
		e.t.Fatalf("start: %d %s", code, got)
	}
}

func (e *debugEnv) put(breakpoint string) recordState {
	code, body := e.do("PUT", "breakpoint", `{"breakpoint":`+breakpoint+`}`)
	var s recordState
	if code != http.StatusOK || json.Unmarshal(body, &s) != nil {
		e.t.Fatalf("put: %d %s", code, body)
	}
	return s
}

// steps waits until the last of the sent messages is taken.
func (e *debugEnv) steps(count int) recordState {
	return e.until(func(s recordState) bool {
		n := 0
		for _, entry := range s.Entries {
			n += entry.Steps
		}
		return n == count
	})
}

func marked(s recordState) (ids []uint64) {
	for _, entry := range s.Entries {
		if entry.BP {
			ids = append(ids, entry.ID)
		}
	}
	return ids
}

// Line 1 goes through both matches, line 2 skips the outer one.
func breakLines() []string {
	return []string{
		first(1, "one x"), step(1, 1, "1", `,"line":"one X"`), step(1, 2, "2.1.1", ""), step(1, 3, "2.1", ""),
		step(1, 4, "2.2", ""), step(1, 5, "2", ""), step(1, 6, "3", ""),
		first(2, "two x"), step(2, 1, "1", ""), step(2, 2, "2", ""), step(2, 3, "3", ""),
	}
}

func TestBreakpointComes(t *testing.T) {
	for _, c := range []struct {
		name, breakpoint string
		marked           []uint64
	}{
		{"input", `{"stage":"0","when":"reaches"}`, []uint64{1, 2}},
		{"input text", `{"stage":"0","when":"matches","expression":"^one x$"}`, []uint64{1}},
		{"first stage", `{"stage":"1","when":"reaches"}`, []uint64{1, 2}},
		{"a match, before its selector", `{"stage":"2","when":"matches","expression":"X"}`, []uint64{1}},
		{"after a skipped match", `{"stage":"3","when":"reaches"}`, []uint64{1, 2}},
		{"first inner match", `{"stage":"2.1","when":"reaches"}`, []uint64{1}},
		{"nested first stage", `{"stage":"2.1.1","when":"matches","expression":"X"}`, []uint64{1}},
		{"second inner stage", `{"stage":"2.2","when":"reaches"}`, []uint64{1}},
		{"the text before the stage", `{"stage":"1","when":"matches","expression":"X"}`, nil},
	} {
		t.Run(c.name, func(t *testing.T) {
			e := newBreakEnv(t)
			// Set before the lines, and on the recorded ones.
			e.record(c.breakpoint)
			e.send(breakLines()...)
			s := e.steps(11)
			if got := marked(s); !slices.Equal(got, c.marked) {
				t.Fatalf("marked %v", got)
			}
			hit := s.Breakpoint.Hit
			if len(c.marked) == 0 {
				if hit != nil || !s.Breakpoint.Armed {
					t.Fatalf("hit %+v", s.Breakpoint)
				}
				return
			}
			if hit == nil || hit.ID != c.marked[0] || s.Breakpoint.Armed {
				t.Fatalf("hit %+v", s.Breakpoint)
			}
			// Armed again: the same marks, no hit among the lines of before.
			again := e.put(c.breakpoint)
			if !slices.Equal(marked(again), c.marked) || again.Breakpoint.Hit != nil || !again.Breakpoint.Armed {
				t.Fatalf("again %v %+v", marked(again), again.Breakpoint)
			}
			if removed := e.put("null"); removed.Breakpoint != nil || marked(removed) != nil {
				t.Fatalf("removed %+v", removed)
			}
		})
	}
}

func TestBreakpointDropped(t *testing.T) {
	for _, c := range []struct {
		name, stage, at string
		marked          []uint64
	}{
		{"the stage itself", "2.1.1", "2.1.1", []uint64{1}},
		{"anywhere in a match", "2", "2.1.1", []uint64{1}},
		{"top level", "3", "3", []uint64{2}},
		{"first stage", "1", "1", []uint64{3}},
	} {
		t.Run(c.name, func(t *testing.T) {
			e := newBreakEnv(t)
			e.record(`{"stage":"` + c.stage + `","when":"dropped"}`)
			e.rec.mu.Lock()
			e.rec.settle = time.Hour
			e.rec.mu.Unlock()
			// 1 stops before 2.1.1, 2 before 3, 3 at the input, 4 is joined, 5 has a gap.
			e.send(first(1, "a"), step(1, 1, "1", ""), first(2, "b"), step(2, 1, "1", ""), step(2, 2, "2", ""),
				first(3, "c"), first(4, "d"), step(4, 1, "1", `,"into":1`), first(5, "e"), step(5, 2, "1", ""))
			if s := e.steps(10); marked(s) != nil {
				t.Fatalf("too early: %v", marked(s))
			}
			e.rec.mu.Lock()
			e.rec.settle = time.Millisecond
			e.rec.mu.Unlock()
			time.Sleep(5 * time.Millisecond)
			s := e.state(0)
			if got := marked(s); !slices.Equal(got, c.marked) {
				t.Fatalf("marked %v", got)
			}
			if hit := s.Breakpoint.Hit; hit == nil || hit.ID != c.marked[0] || hit.Stage != c.at {
				t.Fatalf("hit %+v", hit)
			}
		})
	}
	t.Run("held at Stop", func(t *testing.T) {
		e := newBreakEnv(t)
		e.record(`{"stage":"1","when":"dropped"}`)
		e.send(first(1, "a"))
		e.steps(1)
		e.do("DELETE", "recording", "")
		e.rec.mu.Lock()
		e.rec.settle = time.Hour
		e.rec.mu.Unlock()
		if s := e.state(0); marked(s) != nil || s.Breakpoint.Hit != nil {
			t.Fatalf("%+v", s)
		}
	})
}

func TestBreakpointPinned(t *testing.T) {
	e := newBreakEnv(t)
	e.rec.maxBytes = 3 * len(first(1, "x"))
	e.record(`{"stage":"0","when":"matches","expression":"a"}`)
	e.send(first(1, "a"), first(2, "b"), first(3, "c"), first(4, "d"), first(5, "e"))
	s := e.until(func(s recordState) bool { return s.Oldest == 3 })
	if len(s.Entries) != 4 || s.Entries[0].Line != "a" || s.Breakpoint.Hit.ID != 1 {
		t.Fatalf("%+v", s)
	}
	if code, _ := e.do("GET", "lines/1", ""); code != http.StatusOK {
		t.Fatal(code)
	}
	if s = e.put(`{"stage":"0","when":"matches","expression":"a"}`); len(s.Entries) != 3 {
		t.Fatalf("%+v", s.Entries)
	}
	if code, _ := e.do("GET", "lines/1", ""); code != http.StatusNotFound {
		t.Fatal(code)
	}
	e.send(first(6, "a again"))
	e.until(func(s recordState) bool { return s.Breakpoint.Hit != nil })
	e.do("DELETE", "lines", "")
	if s = e.state(0); len(s.Entries) != 0 || s.Breakpoint.Hit != nil {
		t.Fatalf("%+v", s)
	}
}

func TestBreakpointRefused(t *testing.T) {
	var logged bytes.Buffer
	log.SetOutput(&logged)
	defer log.SetOutput(os.Stderr)
	e := newBreakEnv(t)
	if code, _ := e.do("PUT", "breakpoint", `{"breakpoint":null}`); code != http.StatusConflict {
		t.Fatal(code)
	}
	e.record("null")
	e.send(first(1, "kept"))
	e.steps(1)
	e.do("DELETE", "recording", "")
	for _, b := range []string{
		`{"stage":"4","when":"reaches"}`,
		`{"stage":"2.01","when":"reaches"}`,
		`{"stage":"0","when":"dropped"}`,
		`{"stage":"1","when":"matches"}`,
		`{"stage":"1","when":"matches","expression":"secret("}`,
		`{"stage":"1","when":"matches","expression":"` + strings.Repeat("a", maxExpression+1) + `"}`,
		`{"stage":"1","when":"never"}`,
	} {
		for _, request := range [][3]string{
			{"PUT", "breakpoint", `{"breakpoint":` + b + `}`},
			{"POST", "recording", `{"component":"loki.process.journal","breakpoint":` + b + `}`},
		} {
			if code, body := e.do(request[0], request[1], request[2]); code != http.StatusBadRequest {
				t.Fatalf("%s %s: %d %s", request[0], b, code, body)
			}
		}
	}
	if s := e.state(0); len(s.Entries) != 1 || s.Breakpoint != nil {
		t.Fatalf("%+v", s)
	}
	if strings.Contains(logged.String(), "secret") {
		t.Fatalf("the expression in the log: %s", logged.String())
	}
}

func TestNextStage(t *testing.T) {
	stages := []Stage{{}, {Stages: []Stage{{Stages: []Stage{{}}}, {}}}, {}}
	for last, want := range map[string]string{"0": "1", "1": "2.1.1", "2.1.1": "2.1", "2.1": "2.2", "2": "3", "3": ""} {
		if got := nextStage(stages, last); got != want {
			t.Errorf("after %s: %s", last, got)
		}
	}
}
