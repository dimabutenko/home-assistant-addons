package main

// The recorder of the debugger page: it reads the step stream of one loki.process of the live Alloy (patch 4) between
// Record and Stop and keeps the messages in memory. Real log lines: nothing is written to disk or to the log, and no
// error text holds content of the stream.

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	recordBytes = 8 << 20
	recordTime  = 30 * time.Minute
	// Of the input line in the list.
	recordLineCut = 300
	// Added to the largest max_wait_time: an entry which is silent for longer was dropped.
	recordSettle = 2 * time.Second
	// The default of stage.multiline.
	defaultMaxWait = 3 * time.Second
)

// Why a recording ended; empty while it runs and after Stop.
const (
	endTimeout  = "timeout"
	endReloaded = "reloaded"
	endStream   = "ended"
	endFormat   = "format"
	endTooLong  = "tooLong"
)

type stepHeader struct {
	Gen   uint64  `json:"gen"`
	ID    uint64  `json:"id"`
	N     uint64  `json:"n"`
	Stage string  `json:"stage"`
	Time  string  `json:"time"`
	Line  *string `json:"line"`
	Into  *uint64 `json:"into"`
	Lost  uint64  `json:"lost"`
}

// recordEntry is a line of the list. ID counts in the order of arrival, over all recordings: Alloy has its own numbers.
type recordEntry struct {
	ID         uint64  `json:"id"`
	Time       string  `json:"time"`
	Line       string  `json:"line"`
	Last       string  `json:"last"`
	Into       *uint64 `json:"into,omitempty"`
	Incomplete bool    `json:"incomplete"`
	Steps      int     `json:"steps"`
	At         int64   `json:"at"`
	// It meets the breakpoint.
	BP bool `json:"bp,omitempty"`

	alloyID  uint64
	next     uint64 // the n of the next message
	seq      uint64 // of the last change
	size     int
	messages []json.RawMessage
	text     string // the line as it is after the last message
	came     bool   // to the stage of the breakpoint
}

type recordState struct {
	Recording string        `json:"recording"`
	Component string        `json:"component"`
	Running   bool          `json:"running"`
	Reason    string        `json:"reason"`
	Error     string        `json:"error"`
	Seq       uint64        `json:"seq"`
	Oldest    uint64        `json:"oldest"`
	Lost      uint64        `json:"lost"`
	SettleMs  int64         `json:"settleMs"`
	Now       int64         `json:"now"`
	Ended     int64         `json:"ended"`
	Stages    []Stage       `json:"stages,omitempty"`
	// The breakpoint, absent without one.
	Breakpoint *breakpoint `json:"breakpoint,omitempty"`
	Entries   []recordEntry `json:"entries"`
}

type recorder struct {
	alloyURL   string
	configDir  string
	runningDir string
	client     *http.Client
	maxBytes   int
	maxTime    time.Duration

	op sync.Mutex // one Record or Stop at a time

	mu        sync.Mutex
	recording string
	component Component
	running   bool
	reason    string
	err       string
	settle    time.Duration
	ended     int64 // ms, 0 while running
	cancel    context.CancelFunc
	done      chan struct{} // closed when the stream is closed
	gen       uint64        // 0 until the first message
	lost      uint64
	seq       uint64
	nextID    uint64
	size      int
	entries   []*recordEntry // oldest first
	byAlloy   map[uint64]*recordEntry

	breakpoint *breakpoint
	pinned     *recordEntry // the hit, once it has left the ring
}

func newRecorder(alloyURL, configDir, runningDir string) *recorder {
	return &recorder{
		alloyURL: strings.TrimSuffix(alloyURL, "/"), configDir: configDir, runningDir: runningDir,
		// No proxy from the environment: the stream stays on this host.
		client:   &http.Client{Transport: &http.Transport{ResponseHeaderTimeout: 10 * time.Second}},
		maxBytes: recordBytes, maxTime: recordTime, nextID: 1, byAlloy: map[uint64]*recordEntry{},
	}
}

func (rec *recorder) routes(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/debug/recording", rec.serveStart)
	mux.HandleFunc("DELETE /api/debug/recording", rec.serveStop)
	mux.HandleFunc("GET /api/debug/recording", rec.serveState)
	mux.HandleFunc("GET /api/debug/lines/{id}", rec.serveLine)
	mux.HandleFunc("DELETE /api/debug/lines", rec.serveClear)
	mux.HandleFunc("PUT /api/debug/breakpoint", rec.serveBreakpoint)
}

// running reads the files Alloy runs.
func (rec *recorder) runningFiles() (map[string][]byte, error) {
	dir := rec.runningDir
	if dir == "" {
		dir = rec.configDir
	}
	return readDir(dir)
}

func findProcess(files map[string][]byte, id string) (Component, bool) {
	for _, f := range parseFiles(files) {
		for _, c := range f.Components {
			if c.ID == id && c.Name == "loki.process" {
				return c, true
			}
		}
	}
	return Component{}, false
}

// maxWait is the largest max_wait_time of the chain, 0 without a stage that holds lines.
func maxWait(stages []Stage) time.Duration {
	var longest time.Duration
	for _, s := range stages {
		wait := maxWait(s.Stages)
		if s.Type == "multiline" {
			wait = defaultMaxWait
			for _, a := range s.Args {
				if a.Name != "max_wait_time" {
					continue
				}
				// A value which is not a literal keeps the default.
				if text, err := strconv.Unquote(a.Raw); err == nil {
					if d, err := time.ParseDuration(text); err == nil {
						wait = d
					}
				}
			}
		}
		longest = max(longest, wait)
	}
	return longest
}

func (rec *recorder) start(id string, stop *breakpointRequest) error {
	rec.op.Lock()
	defer rec.op.Unlock()

	rec.mu.Lock()
	running := rec.running
	rec.mu.Unlock()
	if running {
		return fail(http.StatusConflict, "a recording is running")
	}
	files, err := rec.runningFiles()
	if err != nil {
		return fail(http.StatusInternalServerError, "cannot read the config folder")
	}
	if rec.runningDir != "" {
		config, err := readDir(rec.configDir)
		if err != nil {
			return fail(http.StatusInternalServerError, "cannot read the config folder")
		}
		if isStale(config, files) {
			return fail(http.StatusConflict, "the files are newer than the running Alloy: restart the add-on")
		}
	}
	component, ok := findProcess(files, id)
	if !ok {
		return fail(http.StatusNotFound, "no such loki.process")
	}
	armed, err := newBreakpoint(stop, component.Stages)
	if err != nil {
		return err
	}

	ctx, cancel := context.WithTimeout(context.Background(), rec.maxTime)
	body, err := rec.open(ctx, id)
	if err != nil {
		cancel()
		return err
	}

	rec.mu.Lock()
	defer rec.mu.Unlock()
	rec.forget()
	rec.recording = strconv.FormatInt(time.Now().UnixNano(), 36)
	rec.component, rec.running, rec.reason, rec.err = component, true, "", ""
	rec.settle = maxWait(component.Stages) + recordSettle
	rec.gen, rec.lost, rec.ended = 0, 0, 0
	rec.cancel, rec.done = cancel, make(chan struct{})
	rec.setBreakpoint(armed)
	go rec.read(ctx, cancel, body, rec.done)
	return nil
}

// open subscribes to the steps of the component. Alloy answers with its first flush, after it has subscribed.
func (rec *recorder) open(ctx context.Context, id string) (io.ReadCloser, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet,
		rec.alloyURL+"/api/v0/web/debug/"+url.PathEscape(id)+"?steps=1", nil)
	if err != nil {
		return nil, fail(http.StatusInternalServerError, "bad address of Alloy")
	}
	res, err := rec.client.Do(req)
	if err != nil {
		return nil, fail(http.StatusBadGateway, "Alloy does not answer: %v", err)
	}
	if res.StatusCode != http.StatusOK {
		// The text of a refusal: no line has been read yet.
		message, _ := io.ReadAll(io.LimitReader(res.Body, 1<<10))
		res.Body.Close()
		text := strings.TrimSpace(string(message))
		if strings.Contains(text, "live debugging service is disabled") {
			return nil, fail(http.StatusBadGateway, "live debugging is off: see the add-on option live_debugging")
		}
		return nil, fail(http.StatusBadGateway, "Alloy refused the debug stream (HTTP %d): %s", res.StatusCode, text)
	}
	return res.Body, nil
}

// splitMessages cuts the stream at its delimiter |;|.
func splitMessages(data []byte, atEOF bool) (int, []byte, error) {
	if i := bytes.Index(data, []byte("|;|")); i >= 0 {
		return i + 3, data[:i], nil
	}
	if atEOF {
		return len(data), nil, nil // a message which was cut off
	}
	return 0, nil, nil
}

func (rec *recorder) read(ctx context.Context, cancel context.CancelFunc, body io.ReadCloser, done chan struct{}) {
	scanner := bufio.NewScanner(body)
	scanner.Buffer(make([]byte, 64<<10), rec.maxBytes)
	scanner.Split(splitMessages)
	reason := ""
	for reason == "" && scanner.Scan() {
		if len(scanner.Bytes()) > 0 {
			reason = rec.add(bytes.Clone(scanner.Bytes()))
		}
	}
	text := ""
	if reason == "" {
		err := scanner.Err()
		switch {
		case errors.Is(ctx.Err(), context.DeadlineExceeded):
			reason = endTimeout
		case ctx.Err() != nil: // Stop
		case errors.Is(err, bufio.ErrTooLong):
			reason = endTooLong
		default:
			reason = endStream
			if err != nil {
				text = err.Error() // of the connection, never of its content
			}
		}
	}
	cancel()
	body.Close()

	rec.mu.Lock()
	rec.running, rec.reason, rec.err = false, reason, text
	rec.ended = time.Now().UnixMilli()
	rec.sweep()
	rec.mu.Unlock()
	close(done)
	if reason != "" {
		log.Printf("INFO: debug recording ended: %s", reason)
	}
}

// add takes one message of the stream. A non-empty result ends the recording.
func (rec *recorder) add(message []byte) string {
	var h stepHeader
	if json.Unmarshal(message, &h) != nil || (h.Lost == 0 && h.Stage == "") {
		return endFormat
	}
	rec.mu.Lock()
	first := rec.gen == 0 && h.Lost == 0
	component := rec.component
	rec.mu.Unlock()
	// A reload before the first message does not show in gen.
	if first && rec.changed(component) {
		return endReloaded
	}

	rec.mu.Lock()
	defer rec.mu.Unlock()
	now := time.Now().UnixMilli()
	if h.Lost > 0 {
		rec.lost += h.Lost
		out := strconv.Itoa(len(rec.component.Stages))
		for _, e := range rec.entries {
			if !e.Incomplete && e.Into == nil && e.Last != out {
				e.Incomplete = true
				rec.touch(e, now)
			}
		}
		return ""
	}
	if rec.gen == 0 {
		rec.gen = h.Gen
	}
	if h.Gen != rec.gen {
		return endReloaded
	}

	e := rec.byAlloy[h.ID]
	if e == nil {
		if h.N != 0 {
			return "" // evicted, cleared or begun before the recording
		}
		e = &recordEntry{ID: rec.nextID, Time: h.Time, alloyID: h.ID}
		if h.Line != nil {
			e.Line = cutRunes(*h.Line, recordLineCut)
		}
		rec.nextID++
		rec.entries = append(rec.entries, e)
		rec.byAlloy[h.ID] = e
	}
	if h.N != e.next {
		e.Incomplete = true
	}
	e.next = h.N + 1
	e.Last = h.Stage
	e.Steps++
	e.messages = append(e.messages, message)
	e.size += len(message)
	rec.size += len(message)
	if h.Into != nil {
		var into uint64
		if target := rec.byAlloy[*h.Into]; target != nil {
			into = target.ID
			rec.touch(target, now)
		}
		e.Into = &into
	}
	rec.touch(e, now)
	rec.step(e, h)
	for rec.size > rec.maxBytes && len(rec.entries) > 0 {
		old := rec.entries[0]
		rec.entries[0] = nil
		rec.entries = rec.entries[1:]
		rec.size -= old.size
		delete(rec.byAlloy, old.alloyID)
		// The last chance to see that it was dropped; the line of the hit stays readable.
		rec.checkDropped(old, now)
		if b := rec.breakpoint; b != nil && b.Hit != nil && b.Hit.ID == old.ID {
			rec.pinned = old
		}
	}
	return ""
}

func (rec *recorder) touch(e *recordEntry, now int64) {
	rec.seq++
	e.seq, e.At = rec.seq, now
}

// changed says whether the running copy no longer has the component as recorded.
func (rec *recorder) changed(component Component) bool {
	files, err := rec.runningFiles()
	if err != nil {
		return false
	}
	now, ok := findProcess(files, component.ID)
	return !ok || now.Raw != component.Raw
}

func cutRunes(s string, runes int) string {
	n := 0
	for i := range s {
		if n == runes {
			return strings.Clone(s[:i])
		}
		n++
	}
	return s
}

// forget drops all entries; rec.mu is held.
func (rec *recorder) forget() {
	rec.entries, rec.size, rec.pinned = nil, 0, nil
	if rec.breakpoint != nil {
		rec.breakpoint.Hit = nil
	}
	clear(rec.byAlloy)
}

// stop closes the stream and waits for it.
func (rec *recorder) stop() {
	rec.op.Lock()
	defer rec.op.Unlock()
	rec.mu.Lock()
	cancel, done := rec.cancel, rec.done
	rec.mu.Unlock()
	if cancel != nil {
		cancel()
		<-done
	}
}

// state is what changed after seq; the stages come with the first request of a page (after 0).
func (rec *recorder) state(after uint64) recordState {
	rec.mu.Lock()
	defer rec.mu.Unlock()
	rec.sweep()
	s := recordState{
		Recording: rec.recording, Component: rec.component.ID, Running: rec.running, Reason: rec.reason, Error: rec.err,
		Seq: rec.seq, Oldest: rec.nextID, Lost: rec.lost, SettleMs: rec.settle.Milliseconds(), Now: time.Now().UnixMilli(),
		Ended:   rec.ended,
		Entries: []recordEntry{},
	}
	if after == 0 {
		s.Stages = rec.component.Stages
	}
	if len(rec.entries) > 0 {
		s.Oldest = rec.entries[0].ID
	}
	if rec.breakpoint != nil {
		// A copy: it is sent after the lock is released.
		b := *rec.breakpoint
		s.Breakpoint = &b
	}
	if rec.pinned != nil && rec.pinned.seq > after {
		s.Entries = append(s.Entries, *rec.pinned)
	}
	for _, e := range rec.entries {
		if e.seq > after {
			s.Entries = append(s.Entries, *e)
		}
	}
	return s
}

func (rec *recorder) replyState(w http.ResponseWriter, after uint64) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	if err := json.NewEncoder(w).Encode(rec.state(after)); err != nil {
		log.Print("ERROR: cannot send the debug recording")
	}
}

func (rec *recorder) serveStart(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Component  string             `json:"component"`
		Breakpoint *breakpointRequest `json:"breakpoint"`
	}
	err := readRequest(w, r, &req)
	if err == nil {
		err = rec.start(req.Component, req.Breakpoint)
	}
	if err != nil {
		status := http.StatusInternalServerError
		var se *saveError
		if errors.As(err, &se) {
			status = se.status
		}
		log.Printf("WARNING: debug recording refused with status %d", status)
		reply(w, status, map[string]string{"error": err.Error()})
		return
	}
	rec.replyState(w, 0)
}

func (rec *recorder) serveStop(w http.ResponseWriter, _ *http.Request) {
	rec.stop()
	rec.replyState(w, 0)
}

func (rec *recorder) serveState(w http.ResponseWriter, r *http.Request) {
	var after uint64
	if text := r.URL.Query().Get("after"); text != "" {
		var err error
		if after, err = strconv.ParseUint(text, 10, 64); err != nil {
			reply(w, http.StatusBadRequest, map[string]string{"error": "bad after"})
			return
		}
	}
	rec.replyState(w, after)
}

func (rec *recorder) serveClear(w http.ResponseWriter, _ *http.Request) {
	rec.mu.Lock()
	rec.forget()
	rec.mu.Unlock()
	rec.replyState(w, 0)
}

func (rec *recorder) serveLine(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseUint(r.PathValue("id"), 10, 64)
	var messages []json.RawMessage
	found := false
	if err == nil {
		rec.mu.Lock()
		if e := rec.pinned; e != nil && e.ID == id {
			messages, found = e.messages, true
		}
		for _, e := range rec.entries {
			if e.ID == id {
				// Messages are only appended and never changed.
				messages, found = e.messages, true
				break
			}
		}
		rec.mu.Unlock()
	}
	if !found {
		reply(w, http.StatusNotFound, map[string]string{"error": "the line is not recorded any more"})
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	if err := json.NewEncoder(w).Encode(map[string]any{"id": id, "messages": messages}); err != nil {
		log.Print("ERROR: cannot send a recorded line")
	}
}
