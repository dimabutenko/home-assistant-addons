package main

// The recorder of the debugger page: between Record and Stop it reads the step stream of one loki.process of the live
// Alloy (patch 4) and the debug streams of the sources on its path, and keeps the messages in memory. Real log lines:
// nothing is written to disk or to the log, and no error text holds content of a stream.

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"maps"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	recordBytes = 16 << 20 // source and step messages together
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
	// Of the first message: the labels at the input.
	Labels map[string]string `json:"labels"`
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
	// It has steps.
	Arrived bool `json:"arrived"`
	// The source which read it, absent when no message of a source was joined.
	Source string `json:"source,omitempty"`
	// Where a rule drops it on the way; rule 0: the component had no labels left.
	Dropped *ruleRef `json:"dropped,omitempty"`
	// The replay of the rules does not give what Alloy did.
	Differs bool `json:"differs,omitempty"`
	// The source forwarded it without applying its rules.
	NoRules bool `json:"noRules,omitempty"`

	alloyID  uint64
	next     uint64 // the n of the next message
	seq      uint64 // of the last change
	size     int
	messages []json.RawMessage
	text     string // the line as it is after the last message
	came     bool   // to the stage of the breakpoint

	key    joinKey
	source []byte // the message of the source
	chain  int    // of the path
	// What is compared when the steps and the source message are both there: the replayed and the real input.
	end, input map[string]string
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
	// The places of reusable blocks among the stages, with them.
	blockView
	// The breakpoint, absent without one.
	Breakpoint *breakpoint `json:"breakpoint,omitempty"`
	// The path of the lines, with the first request of a page.
	Path *debugPath `json:"path,omitempty"`
	// The sources of the path whose stream does not give messages.
	SourceErrors []sourceError `json:"sourceErrors,omitempty"`
	Entries      []recordEntry `json:"entries"`
}

type sourceError struct {
	Component string `json:"component"`
	Error     string `json:"error"`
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
	blocks    blockView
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

	path         *debugPath
	sourceErrors []sourceError
	// Why the recording is to end, when that was not seen in the stream.
	forced string
	// The entries with only one of source message and steps.
	waitSteps, waitSource map[joinKey][]*recordEntry
}

func newRecorder(alloyURL, configDir, runningDir string) *recorder {
	return &recorder{
		alloyURL: strings.TrimSuffix(alloyURL, "/"), configDir: configDir, runningDir: runningDir,
		// No proxy from the environment: the stream stays on this host.
		client:   &http.Client{Transport: &http.Transport{ResponseHeaderTimeout: 10 * time.Second}},
		maxBytes: recordBytes, maxTime: recordTime, nextID: 1, byAlloy: map[uint64]*recordEntry{},
		waitSteps: map[joinKey][]*recordEntry{}, waitSource: map[joinKey][]*recordEntry{},
	}
}

func (rec *recorder) routes(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/debug/recording", rec.serveStart)
	mux.HandleFunc("DELETE /api/debug/recording", rec.serveStop)
	mux.HandleFunc("GET /api/debug/recording", rec.serveState)
	mux.HandleFunc("GET /api/debug/stages", rec.serveStages)
	mux.HandleFunc("GET /api/debug/lines/{id}", rec.serveLine)
	mux.HandleFunc("DELETE /api/debug/lines", rec.serveClear)
	mux.HandleFunc("PUT /api/debug/breakpoint", rec.serveBreakpoint)
}

// running reads the files Alloy runs.
func (rec *recorder) runningFiles() (map[string][]byte, error) {
	if rec.runningDir != "" {
		return readDir(rec.runningDir)
	}
	x, err := expandFolder(rec.configDir)
	if err != nil {
		return nil, err
	}
	return x.Files, nil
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
		blocks, err := readBlocks(rec.configDir)
		if err != nil {
			return fail(http.StatusInternalServerError, "cannot read the config folder")
		}
		if staleFiles(config, blocks, files) {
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

	// Read after the files above: a change between the two leaves only the frames off.
	_, view, _ := folderView(rec.configDir, id)
	path := buildPath(files, id)

	ctx, cancel := context.WithTimeout(context.Background(), rec.maxTime)
	// The sources first: a line must not reach the stages before its source is followed.
	sources, refused := rec.openSources(ctx, path.Sources)
	body, err := rec.open(ctx, id, "?steps=1")
	if err != nil {
		cancel()
		for _, b := range sources {
			b.Close()
		}
		return err
	}

	rec.mu.Lock()
	defer rec.mu.Unlock()
	rec.forget()
	rec.recording = strconv.FormatInt(time.Now().UnixNano(), 36)
	rec.component, rec.running, rec.reason, rec.err = component, true, "", ""
	rec.blocks = view
	rec.settle = maxWait(component.Stages) + recordSettle
	rec.gen, rec.lost, rec.ended = 0, 0, 0
	rec.path, rec.sourceErrors, rec.forced = path, refused, ""
	rec.cancel, rec.done = cancel, make(chan struct{})
	rec.setBreakpoint(armed)
	var reading sync.WaitGroup
	for source, b := range sources {
		reading.Add(1)
		go func() {
			defer reading.Done()
			rec.readSource(ctx, source, b)
		}()
	}
	go rec.read(ctx, cancel, body, &reading, rec.done)
	return nil
}

// open subscribes to the debug stream of a component, to its steps with ?steps=1. Alloy answers with its first flush,
// after it has subscribed.
func (rec *recorder) open(ctx context.Context, id, query string) (io.ReadCloser, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet,
		rec.alloyURL+"/api/v0/web/debug/"+url.PathEscape(id)+query, nil)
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

// openSources subscribes to all sources at once: each one answers only with the first flush.
func (rec *recorder) openSources(ctx context.Context, ids []string) (map[string]io.ReadCloser, []sourceError) {
	bodies, errs := make([]io.ReadCloser, len(ids)), make([]error, len(ids))
	var opening sync.WaitGroup
	for i, id := range ids {
		opening.Add(1)
		go func() {
			defer opening.Done()
			bodies[i], errs[i] = rec.open(ctx, id, "")
		}()
	}
	opening.Wait()
	open := map[string]io.ReadCloser{}
	var refused []sourceError
	for i, id := range ids {
		if errs[i] != nil {
			refused = append(refused, sourceError{id, errs[i].Error()})
		} else {
			open[id] = bodies[i]
		}
	}
	return open, refused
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

// readSource reads the stream of one source. Its end does not end the recording.
func (rec *recorder) readSource(ctx context.Context, component string, body io.ReadCloser) {
	defer body.Close()
	scanner := bufio.NewScanner(body)
	scanner.Buffer(make([]byte, 64<<10), rec.maxBytes)
	scanner.Split(splitSourceMessages)
	problem := ""
	for scanner.Scan() {
		if len(scanner.Bytes()) == 0 {
			continue
		}
		if err := rec.addSource(component, bytes.Clone(scanner.Bytes())); err != nil {
			problem = err.Error()
		}
	}
	if ctx.Err() == nil {
		problem = "the stream ended"
		if errors.Is(scanner.Err(), bufio.ErrTooLong) {
			problem = "a message is too long"
		}
	}
	if problem != "" {
		rec.mu.Lock()
		rec.sourceErrors = append(rec.sourceErrors, sourceError{component, problem})
		rec.mu.Unlock()
		log.Print("WARNING: debug recording: the stream of a source failed")
	}
}

func (rec *recorder) read(ctx context.Context, cancel context.CancelFunc, body io.ReadCloser, sources *sync.WaitGroup, done chan struct{}) {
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
	sources.Wait()

	rec.mu.Lock()
	if rec.forced != "" {
		reason, text = rec.forced, ""
	}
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
			if e.Arrived && !e.Incomplete && e.Into == nil && e.Last != out {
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
		e = rec.begin(h)
		e.alloyID = h.ID
		rec.byAlloy[h.ID] = e
	}
	if h.N != e.next {
		e.Incomplete = true
	}
	e.next = h.N + 1
	e.Last = h.Stage
	e.Steps++
	e.Arrived = true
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
	rec.evict(now)
	return ""
}

// begin is the entry for the first step message of a line: the one its source message began, or a new one; rec.mu is
// held.
func (rec *recorder) begin(h stepHeader) *recordEntry {
	var key joinKey
	at, err := time.Parse(time.RFC3339Nano, h.Time)
	joinable := err == nil && h.Line != nil && len(rec.path.Chains) > 0
	if joinable {
		key = joinKey{at.UnixNano(), *h.Line}
		e := take(rec.waitSteps, key, func(e *recordEntry) int {
			switch {
			case e.Dropped != nil:
				return 1
			case e.end != nil && maps.Equal(e.end, h.Labels):
				return 3
			}
			return 2
		})
		if e != nil {
			e.input = h.Labels
			e.joined()
			return e
		}
	}
	e := &recordEntry{ID: rec.nextID, Time: h.Time, key: key}
	if h.Line != nil {
		e.Line = cutRunes(*h.Line, recordLineCut)
	}
	rec.nextID++
	rec.entries = append(rec.entries, e)
	if joinable {
		e.input = h.Labels
		rec.waitSource[key] = append(rec.waitSource[key], e)
	}
	return e
}

// evict removes the oldest entries while the ring is too large; rec.mu is held.
func (rec *recorder) evict(now int64) {
	for rec.size > rec.maxBytes && len(rec.entries) > 0 {
		old := rec.entries[0]
		rec.entries[0] = nil
		rec.entries = rec.entries[1:]
		rec.size -= old.size
		if rec.byAlloy[old.alloyID] == old {
			delete(rec.byAlloy, old.alloyID)
		}
		drop(rec.waitSteps, old.key, old)
		drop(rec.waitSource, old.key, old)
		// The last chance to see that it was dropped; the line of the hit stays readable.
		rec.checkDropped(old, now)
		if b := rec.breakpoint; b != nil && b.Hit != nil && b.Hit.ID == old.ID {
			rec.pinned = old
		}
	}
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
	clear(rec.waitSteps)
	clear(rec.waitSource)
}

// checkPath ends the recording when a component of its path is not what it was. A component without a path is left to
// the step stream.
func (rec *recorder) checkPath() {
	rec.mu.Lock()
	running, path, process, cancel, done := rec.running, rec.path, rec.component.ID, rec.cancel, rec.done
	rec.mu.Unlock()
	if !running || len(path.Chains) == 0 {
		return
	}
	files, err := rec.runningFiles()
	if err != nil || maps.Equal(buildPath(files, process).watched, path.watched) {
		return
	}
	rec.mu.Lock()
	if rec.done == done && rec.running {
		rec.forced = endReloaded
	}
	rec.mu.Unlock()
	cancel()
	<-done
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
		s.Stages, s.blockView, s.Path = rec.component.Stages, rec.blocks, rec.path
	}
	s.SourceErrors = slices.Clone(rec.sourceErrors)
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
	rec.checkPath()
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
	var line recordEntry
	var path *debugPath
	found := false
	if err == nil {
		rec.mu.Lock()
		path = rec.path
		if e := rec.pinned; e != nil && e.ID == id {
			line, found = *e, true
		}
		for _, e := range rec.entries {
			if e.ID == id {
				// Messages are only appended and never changed.
				line, found = *e, true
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
	answer := map[string]any{"id": id, "messages": line.messages}
	if line.messages == nil {
		answer["messages"] = []json.RawMessage{}
	}
	if line.source != nil {
		answer["rules"] = path.lineRules(line.chain, line.source)
	}
	if err := json.NewEncoder(w).Encode(answer); err != nil {
		log.Print("ERROR: cannot send a recorded line")
	}
}
