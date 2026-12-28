package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

const debugConfig = `loki.process "journal" {
  forward_to = []
  stage.match {
    selector = "{a=\"b\"}"
    stage.multiline {
      firstline     = "x"
      max_wait_time = "7s"
    }
  }
  stage.labels { values = {} }
}
`

// fakeAlloy serves one step stream at a time; send writes to it, gone is closed when the reader leaves. The stream of a
// source is there when sources has its component.
type fakeAlloy struct {
	status  int
	refusal string

	mu     sync.Mutex
	chunks chan string // closing it ends the stream
	gone   chan struct{}
	query  string

	sources map[string]*fakeStream
}

type fakeStream struct {
	chunks chan string
	gone   chan struct{}
}

func (f *fakeAlloy) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if f.status != 0 {
		http.Error(w, f.refusal, f.status)
		return
	}
	f.mu.Lock()
	chunks, gone := f.chunks, f.gone
	if r.URL.RawQuery == "" {
		s := f.sources[strings.TrimPrefix(r.URL.Path, "/api/v0/web/debug/")]
		if s == nil {
			f.mu.Unlock()
			http.Error(w, "component not found", http.StatusNotFound)
			return
		}
		chunks, gone = s.chunks, s.gone
	} else {
		f.query = r.URL.Path + "?" + r.URL.RawQuery
	}
	f.mu.Unlock()
	defer close(gone)
	w.(http.Flusher).Flush()
	for {
		select {
		case c, ok := <-chunks:
			if !ok {
				return
			}
			_, _ = io.WriteString(w, c)
			w.(http.Flusher).Flush()
		case <-r.Context().Done():
			return
		}
	}
}

type debugEnv struct {
	t               *testing.T
	rec             *recorder
	alloy           *fakeAlloy
	config, running string
	mux             *http.ServeMux
}

func newDebugEnv(t *testing.T) *debugEnv {
	e := &debugEnv{t: t, alloy: &fakeAlloy{}, config: t.TempDir(), running: t.TempDir(), mux: http.NewServeMux()}
	e.write(e.config, debugConfig)
	e.write(e.running, debugConfig)
	server := httptest.NewServer(e.alloy)
	t.Cleanup(server.Close)
	e.rec = newRecorder(server.URL, e.config, e.running)
	t.Cleanup(e.rec.stop) // before the server closes
	e.rec.routes(e.mux)
	return e
}

func (e *debugEnv) write(dir, text string) {
	if err := os.WriteFile(filepath.Join(dir, "a.alloy"), []byte(text), 0o600); err != nil {
		e.t.Fatal(err)
	}
}

func (e *debugEnv) do(method, path, body string) (int, []byte) {
	r := httptest.NewRequest(method, "/api/debug/"+path, strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	e.mux.ServeHTTP(w, r)
	return w.Code, w.Body.Bytes()
}

func (e *debugEnv) start() {
	e.alloy.mu.Lock()
	e.alloy.chunks, e.alloy.gone = make(chan string), make(chan struct{})
	e.alloy.mu.Unlock()
	if code, body := e.do("POST", "recording", `{"component":"loki.process.journal"}`); code != http.StatusOK {
		e.t.Fatalf("start: %d %s", code, body)
	}
}

func (e *debugEnv) send(messages ...string) {
	for _, m := range messages {
		e.chunk(m + "|;|")
	}
}

func (e *debugEnv) chunk(c string) {
	select {
	case e.alloy.chunks <- c:
	case <-time.After(5 * time.Second):
		e.t.Fatal("the stream is not read")
	}
}

func (e *debugEnv) state(after uint64) (s recordState) {
	code, body := e.do("GET", "recording?after="+strconv.FormatUint(after, 10), "")
	if code != http.StatusOK {
		e.t.Fatalf("state: %d %s", code, body)
	}
	if err := json.Unmarshal(body, &s); err != nil {
		e.t.Fatal(err)
	}
	return s
}

// until waits for the state the reader is about to reach.
func (e *debugEnv) until(ok func(recordState) bool) recordState {
	deadline := time.Now().Add(5 * time.Second)
	for {
		s := e.state(0)
		if ok(s) {
			return s
		}
		if time.Now().After(deadline) {
			e.t.Fatalf("state not reached: %+v", s)
		}
		time.Sleep(5 * time.Millisecond)
	}
}

func (e *debugEnv) closed() {
	select {
	case <-e.alloy.gone:
	case <-time.After(5 * time.Second):
		e.t.Fatal("the stream is still open")
	}
}

func step(id, n int, stage, more string) string {
	return fmt.Sprintf(`{"gen":1,"id":%d,"n":%d,"stage":%q%s}`, id, n, stage, more)
}

func first(id int, line string) string {
	quoted, _ := json.Marshal(line)
	return step(id, 0, "0", `,"time":"2026-01-02T03:04:05Z","line":`+string(quoted))
}

func stopped(reason string) func(recordState) bool {
	return func(s recordState) bool { return !s.Running && s.Reason == reason }
}

func TestRecordLines(t *testing.T) {
	var logged bytes.Buffer
	log.SetOutput(&logged)
	defer log.SetOutput(os.Stderr)
	e := newDebugEnv(t)
	e.start()
	if want := "/api/v0/web/debug/loki.process.journal?steps=1"; e.alloy.query != want {
		t.Fatalf("query %q", e.alloy.query)
	}
	// A message cut in the middle of its delimiter, and |;| escaped inside a line.
	one := step(5, 0, "0", `,"time":"2026-01-02T03:04:05Z","line":"secret |\u003b| one"`)
	e.chunk(one[:10])
	e.chunk(one[10:] + "|;")
	e.chunk("|")
	e.send(first(6, strings.Repeat("я", 400)), step(5, 1, "1", ""), step(5, 2, "2", ""))
	s := e.until(func(s recordState) bool { return len(s.Entries) == 2 && s.Entries[0].Steps == 3 })
	a, b := s.Entries[0], s.Entries[1]
	if !s.Running || s.Component != "loki.process.journal" || s.SettleMs != 9000 || len(s.Stages) != 2 || s.Oldest != 1 {
		t.Fatalf("state %+v", s)
	}
	if a.ID != 1 || a.Line != "secret |;| one" || a.Last != "2" || a.Time != "2026-01-02T03:04:05Z" || a.Into != nil || a.Incomplete {
		t.Fatalf("entry %+v", a)
	}
	if len([]rune(b.Line)) != recordLineCut {
		t.Fatalf("cut to %d", len([]rune(b.Line)))
	}
	if after := e.state(s.Seq); len(after.Entries) != 0 || after.Stages != nil {
		t.Fatalf("after %+v", after)
	}
	code, body := e.do("GET", "lines/1", "")
	var line struct{ Messages []stepHeader }
	if code != http.StatusOK || json.Unmarshal(body, &line) != nil || len(line.Messages) != 3 || *line.Messages[0].Line != "secret |;| one" {
		t.Fatalf("line: %d %s", code, body)
	}

	// A gap, a join and a loss.
	e.send(step(6, 2, "1", ""), first(7, "three"), step(7, 1, "1.1", `,"into":5`), first(8, "four"), `{"lost":3}`)
	s = e.until(func(s recordState) bool { return s.Lost == 3 })
	out, gap, joined, open := s.Entries[0], s.Entries[1], s.Entries[2], s.Entries[3]
	if out.Incomplete || !gap.Incomplete || joined.Incomplete || !open.Incomplete || joined.Into == nil || *joined.Into != 1 {
		t.Fatalf("entries %+v", s.Entries)
	}

	// Clear: the recording goes on, what is left of an old entry is ignored.
	if code, _ := e.do("DELETE", "lines", ""); code != http.StatusOK {
		t.Fatal(code)
	}
	e.send(step(8, 1, "1", ""), first(9, "five"))
	s = e.until(func(s recordState) bool { return len(s.Entries) == 1 })
	if s.Oldest != 5 || s.Entries[0].Line != "five" || !s.Running {
		t.Fatalf("after clear %+v", s)
	}
	if code, _ := e.do("GET", "lines/1", ""); code != http.StatusNotFound {
		t.Fatal(code)
	}

	// Stop closes the stream and keeps the lines.
	if code, _ := e.do("DELETE", "recording", ""); code != http.StatusOK {
		t.Fatal(code)
	}
	e.closed()
	if s = e.state(0); s.Running || s.Reason != "" || len(s.Entries) != 1 || s.Ended == 0 || s.Ended > s.Now {
		t.Fatalf("after stop %+v", s)
	}
	if text := logged.String(); strings.Contains(text, "secret") || strings.Contains(text, "five") {
		t.Fatalf("a line in the log: %s", text)
	}
}

func TestRecordEviction(t *testing.T) {
	e := newDebugEnv(t)
	e.rec.maxBytes = 3 * len(first(1, "x"))
	e.start()
	e.send(first(1, "a"), first(2, "b"), first(3, "c"), first(4, "d"))
	s := e.until(func(s recordState) bool { return s.Oldest == 2 && len(s.Entries) == 3 })
	if s.Entries[0].Line != "b" {
		t.Fatalf("%+v", s.Entries)
	}
	e.send(step(1, 1, "1", ""), first(5, "e"))
	if s = e.until(func(s recordState) bool { return s.Oldest == 3 }); s.Entries[len(s.Entries)-1].Line != "e" {
		t.Fatalf("%+v", s.Entries)
	}
}

func TestRecordEnds(t *testing.T) {
	for _, c := range []struct {
		name, reason string
		act          func(e *debugEnv)
	}{
		{"gen", endReloaded, func(e *debugEnv) {
			e.send(first(1, "a"), `{"gen":2,"id":2,"n":0,"stage":"0"}`)
		}},
		{"reload before the first message", endReloaded, func(e *debugEnv) {
			e.write(e.running, strings.Replace(debugConfig, "7s", "8s", 1))
			e.send(first(1, "a"))
		}},
		{"not steps", endFormat, func(e *debugEnv) { e.send("[IN]: timestamp: ...") }},
		{"end of the stream", endStream, func(e *debugEnv) { close(e.alloy.chunks) }},
		{"long message", endTooLong, func(e *debugEnv) { e.chunk(strings.Repeat("x", 200<<10)) }},
	} {
		t.Run(c.name, func(t *testing.T) {
			e := newDebugEnv(t)
			e.rec.maxBytes = 100 << 10
			e.start()
			c.act(e)
			e.until(stopped(c.reason))
			e.closed()
		})
	}
	t.Run("time limit", func(t *testing.T) {
		e := newDebugEnv(t)
		e.rec.maxTime = 50 * time.Millisecond
		e.start()
		e.until(stopped(endTimeout))
		e.closed()
	})
}

func TestRecordRefused(t *testing.T) {
	e := newDebugEnv(t)
	refused := func(body string, status int, text string) {
		t.Helper()
		code, got := e.do("POST", "recording", body)
		if code != status || !strings.Contains(string(got), text) {
			t.Fatalf("%d %s", code, got)
		}
	}
	const journal = `{"component":"loki.process.journal"}`
	refused(`{"component":"loki.process.none"}`, http.StatusNotFound, "no such")
	e.write(e.config, debugConfig+"\n// edited\n")
	refused(journal, http.StatusConflict, "restart")
	e.write(e.config, debugConfig)
	e.alloy.status, e.alloy.refusal = http.StatusInternalServerError, "the live debugging service is disabled. Check the documentation"
	refused(journal, http.StatusBadGateway, "live_debugging")
	e.alloy.status = 0
	e.start()
	refused(journal, http.StatusConflict, "running")
	e.send(first(1, "kept"))
	e.until(func(s recordState) bool { return len(s.Entries) == 1 })
	e.do("DELETE", "recording", "")
	// A refused Record keeps the lines.
	e.alloy.status, e.alloy.refusal = http.StatusNotFound, "component not found"
	refused(journal, http.StatusBadGateway, "component not found")
	if s := e.state(0); len(s.Entries) != 1 {
		t.Fatalf("%+v", s)
	}
}

// The running copy is the expansion of the files: a recording is not refused and has the expanded stages.
func TestRecordWithBlocks(t *testing.T) {
	e := newDebugEnv(t)
	if err := os.Mkdir(filepath.Join(e.config, blocksDir), 0o755); err != nil {
		t.Fatal(err)
	}
	put(t, filepath.Join(e.config, blocksDir, "labels.stages"), "stage.labels { values = {} }\n")
	e.write(e.config, strings.Replace(debugConfig, "stage.labels { values = {} }", `stage.use "labels" {}`, 1))
	e.start()
	if s := e.state(0); !s.Running || len(s.Stages) != 2 || s.Stages[1].Type != "labels" {
		t.Errorf("%+v", s.Stages)
	}
	e.do(http.MethodDelete, "recording", "")
	// A changed definition is not what Alloy runs.
	put(t, filepath.Join(e.config, blocksDir, "labels.stages"), "stage.decolorize {}\n")
	if code, body := e.do(http.MethodPost, "recording", `{"component":"loki.process.journal"}`); code != http.StatusConflict {
		t.Error(code, string(body))
	}
}

// Two places, one inside a match with a stage in its slot; a stage after it moves.
func TestDebugBlockView(t *testing.T) {
	e := newDebugEnv(t)
	if err := os.Mkdir(filepath.Join(e.config, blocksDir), 0o755); err != nil {
		t.Fatal(err)
	}
	put(t, filepath.Join(e.config, blocksDir, "app.stages"), `// title: App log
stage.decolorize {}
stage.slot "own" {}
stage.match {
  selector = "{a=\"b\"}"
  stage.drop { expression = "x" }
}
`)
	e.write(e.config, `loki.process "journal" {
  forward_to = []
  stage.match {
    selector = "{a=\"b\"}"
    // Photo app
    stage.use "app" {
      slot "own" {
        stage.labels { values = {} }
      }
    }
    stage.decolorize {}
  }
  stage.use "app" {}
}
`)
	x, err := expandFolder(e.config)
	if err != nil {
		t.Fatal(err)
	}
	e.write(e.running, string(x.Files["a.alloy"]))
	// 1.1 and 1 keep their positions; a slot is a level of its own.
	want := `{"blocks":[{"at":"1.1","stages":3,"title":"App log","comment":"Photo app"},{"at":"2","stages":2,"title":"App log"}],` +
		`"edit":{"1.2":"1.1.1.1","1.3":"1.1","1.3.1":"1.1","1.4":"1.2","3":"2","3.1":"2"}}`
	check := func(name string, view blockView) {
		if got, _ := json.Marshal(view); string(got) != want {
			t.Errorf("%s: %s", name, got)
		}
	}
	code, body := e.do(http.MethodGet, "stages?component=loki.process.journal", "")
	var before struct {
		Stages []Stage `json:"stages"`
		blockView
	}
	if err := json.Unmarshal(body, &before); err != nil || code != http.StatusOK || len(before.Stages) != 3 {
		t.Fatal(code, string(body), err)
	}
	check("before", before.blockView)
	e.start()
	check("recording", e.state(0).blockView)
	if s := e.state(1); s.Blocks != nil || s.Edit != nil {
		t.Error("with a later request:", s.blockView)
	}
	if code, _ := e.do(http.MethodGet, "stages?component=none", ""); code != http.StatusNotFound {
		t.Error(code)
	}
}
