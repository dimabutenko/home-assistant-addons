package main

// The breakpoint of the debugger: one condition on a stage of the recorded loki.process. Every recorded line which meets
// it is marked; the first one of those which begin after it was armed is the hit. Alloy is never paused.

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const (
	whenReaches = "reaches"
	whenMatches = "matches"
	whenDropped = "dropped"

	maxExpression = 1000
)

type breakpointRequest struct {
	Stage      string `json:"stage"`
	When       string `json:"when"`
	Expression string `json:"expression,omitempty"`
}

type breakpointHit struct {
	ID uint64 `json:"id"`
	// The stage of the breakpoint; for `dropped` the one which dropped the line.
	Stage string `json:"stage"`
}

type breakpoint struct {
	breakpointRequest
	Armed bool           `json:"armed"`
	Hit   *breakpointHit `json:"hit,omitempty"`

	re *regexp.Regexp
	// Entries with a smaller id had begun before it was armed.
	from uint64
}

// stageAt is the stage with this position, like "31.2".
func stageAt(stages []Stage, path string) (Stage, bool) {
	var found Stage
	for _, part := range strings.Split(path, ".") {
		n, err := strconv.Atoi(part)
		if err != nil || n < 1 || n > len(stages) || part != strconv.Itoa(n) {
			return Stage{}, false
		}
		found = stages[n-1]
		stages = found.Stages
	}
	return found, true
}

// newBreakpoint checks a request against the stages; nil for nil. The errors are for the page only, never for the log.
func newBreakpoint(req *breakpointRequest, stages []Stage) (*breakpoint, error) {
	if req == nil {
		return nil, nil
	}
	b := &breakpoint{breakpointRequest: *req, Armed: true}
	if _, ok := stageAt(stages, b.Stage); !ok && b.Stage != "0" {
		return nil, fail(http.StatusBadRequest, "the recorded stages have no stage %q", cutRunes(b.Stage, 20))
	}
	switch b.When {
	case whenMatches:
		if b.Expression == "" {
			return nil, fail(http.StatusBadRequest, "the expression is empty")
		}
		if len(b.Expression) > maxExpression {
			return nil, fail(http.StatusBadRequest, "the expression is longer than %d characters", maxExpression)
		}
		re, err := regexp.Compile(b.Expression)
		if err != nil {
			return nil, fail(http.StatusBadRequest, "bad expression: %v", err)
		}
		b.re = re
	case whenDropped:
		if b.Stage == "0" {
			return nil, fail(http.StatusBadRequest, "a line is not dropped at the input")
		}
		b.Expression = ""
	case whenReaches:
		b.Expression = ""
	default:
		return nil, fail(http.StatusBadRequest, "no such condition")
	}
	return b, nil
}

// comes says whether the message tells that the line came to the stage, and whether its text there is the one after the
// message or before it. Alloy reports a stage after it has run.
func (b *breakpoint) comes(h stepHeader) (came, after bool) {
	if b.Stage == "0" {
		return h.Stage == "0", true
	}
	parent, last := "", b.Stage
	if i := strings.LastIndexByte(b.Stage, '.'); i >= 0 {
		parent, last = b.Stage[:i+1], b.Stage[i+1:]
	}
	n, _ := strconv.Atoi(last)
	switch {
	case n > 1:
		// A joined line does not go on.
		return h.Stage == parent+strconv.Itoa(n-1) && h.Into == nil, true
	case parent == "":
		return h.Stage == "0", true
	default:
		// The first stage of a match: only its own message, or one from inside it, tells that the selector matched.
		return h.Stage == b.Stage || strings.HasPrefix(h.Stage, b.Stage+"."), false
	}
}

// nextStage is the stage a line reaches after the message of `last`, "" after the last one. The same rule as in
// web/src/model/debug.ts.
func nextStage(stages []Stage, last string) string {
	var path []string
	list := stages
	next := 0
	if last != "0" {
		parts := strings.Split(last, ".")
		for _, part := range parts[:len(parts)-1] {
			n, _ := strconv.Atoi(part)
			if n < 1 || n > len(list) {
				return ""
			}
			list = list[n-1].Stages
		}
		path = parts[:len(parts)-1]
		next, _ = strconv.Atoi(parts[len(parts)-1])
	}
	if next >= len(list) {
		// After the last inner stage comes the message of the match itself.
		return strings.Join(path, ".")
	}
	path = append(path, strconv.Itoa(next+1))
	for inner := list[next].Stages; len(inner) > 0; inner = inner[0].Stages {
		path = append(path, "1")
	}
	return strings.Join(path, ".")
}

// meet marks the entry and takes it as the hit when the breakpoint waits for one; rec.mu is held.
func (rec *recorder) meet(e *recordEntry, stage string) {
	e.BP = true
	rec.seq++
	e.seq = rec.seq // not At: the line is as silent as before
	if b := rec.breakpoint; b.Armed && e.ID >= b.from {
		b.Armed, b.Hit = false, &breakpointHit{ID: e.ID, Stage: stage}
	}
}

// step follows one message of an entry: the text of its line and the conditions on coming to a stage; rec.mu is held.
func (rec *recorder) step(e *recordEntry, h stepHeader) {
	before := e.text
	if h.Line != nil {
		e.text = *h.Line
	}
	b := rec.breakpoint
	if b == nil || b.When == whenDropped || e.came || e.Incomplete {
		return
	}
	came, after := b.comes(h)
	if !came {
		return
	}
	e.came = true
	text := e.text
	if !after {
		text = before
	}
	if b.re == nil || b.re.MatchString(text) {
		rec.meet(e, b.Stage)
	}
}

// checkDropped marks the entry if it was dropped at the stage of the breakpoint; rec.mu is held.
func (rec *recorder) checkDropped(e *recordEntry, now int64) {
	b := rec.breakpoint
	if b == nil || b.When != whenDropped || e.BP || !e.Arrived || e.Incomplete || e.Into != nil ||
		e.Last == strconv.Itoa(len(rec.component.Stages)) {
		return
	}
	// A line which was held when the recording ended is not known to be dropped.
	if !rec.running {
		now = rec.ended
	}
	if now-e.At < rec.settle.Milliseconds() {
		return
	}
	if at := nextStage(rec.component.Stages, e.Last); at == b.Stage || strings.HasPrefix(at, b.Stage+".") {
		rec.meet(e, at)
	}
}

// sweep finds the lines which have been silent long enough to be dropped; rec.mu is held. It needs no timer: the state
// is asked for, or the entry leaves the ring, before anybody could see the difference.
func (rec *recorder) sweep() {
	if rec.breakpoint == nil || rec.breakpoint.When != whenDropped {
		return
	}
	now := time.Now().UnixMilli()
	if rec.pinned != nil {
		rec.checkDropped(rec.pinned, now)
	}
	for _, e := range rec.entries {
		rec.checkDropped(e, now)
	}
}

// setBreakpoint replaces the breakpoint and marks the lines recorded so far; rec.mu is held.
func (rec *recorder) setBreakpoint(b *breakpoint) {
	rec.pinned = nil
	rec.breakpoint = b
	if b != nil {
		b.from = rec.nextID
	}
	for _, e := range rec.entries {
		if e.BP {
			rec.seq++
			e.BP, e.seq = false, rec.seq
		}
		e.came = false
		if b == nil || b.When == whenDropped || e.Incomplete {
			continue
		}
		e.text = ""
		for _, message := range e.messages {
			var h stepHeader
			// It was read once already.
			if json.Unmarshal(message, &h) == nil {
				rec.step(e, h)
			}
		}
	}
	rec.sweep()
}

func (rec *recorder) serveBreakpoint(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Breakpoint *breakpointRequest `json:"breakpoint"`
	}
	err := readRequest(w, r, &req)
	if err == nil {
		err = rec.changeBreakpoint(req.Breakpoint)
	}
	if err != nil {
		status := http.StatusInternalServerError
		var se *saveError
		if errors.As(err, &se) {
			status = se.status
		}
		log.Printf("WARNING: debug breakpoint refused with status %d", status)
		reply(w, status, map[string]string{"error": err.Error()})
		return
	}
	rec.replyState(w, 0)
}

func (rec *recorder) changeBreakpoint(req *breakpointRequest) error {
	rec.op.Lock()
	defer rec.op.Unlock()
	rec.mu.Lock()
	defer rec.mu.Unlock()
	if rec.recording == "" {
		return fail(http.StatusConflict, "nothing is recorded")
	}
	b, err := newBreakpoint(req, rec.component.Stages)
	if err != nil {
		return err
	}
	rec.setBreakpoint(b)
	return nil
}
