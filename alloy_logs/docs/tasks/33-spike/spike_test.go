package main

// Spike of task 33: a spikeLine of lines through the stage dry run. Not part of the add-on: copy it next to backend/*.go
// and run `go test -run Spike -v`. SPIKE_ALLOY is the Alloy binary; SPIKE_PIPELINE an optional file with one
// loki.process (a real pipeline, kept out of the repository); SPIKE_PART selects small or big. Windows only (memory).

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"maps"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"testing"
	"time"
	"unsafe"
)

const marker = "__dr_line"

type spikeLine struct {
	line   string
	labels map[string]string
}

type res struct {
	ready, collect, total time.Duration
	peak                  uint64
	config                int
	in, out               []map[int]Entry // per component, by line number
	bytes                 int
	err                   error
}

func peakOf(pid int) uint64 {
	h, err := syscall.OpenProcess(0x0400|0x0010, false, uint32(pid))
	if err != nil {
		return 0
	}
	defer syscall.CloseHandle(h)
	var c struct {
		cb, faults                                           uint32
		peak, ws, qpp, qp, qpnp, qnp, pagefile, peakPagefile uintptr
	}
	c.cb = uint32(unsafe.Sizeof(c))
	ok, _, _ := syscall.NewLazyDLL("kernel32.dll").NewProc("K32GetProcessMemoryInfo").Call(uintptr(h), uintptr(unsafe.Pointer(&c)), uintptr(c.cb))
	if ok == 0 {
		return 0
	}
	return uint64(c.peak)
}

var boundary = regexp.MustCompile(`\|;\|(\[(?:IN|OUT)\]: )`)

func messages(data string) (in, out map[int]Entry, bad int) {
	in, out = map[int]Entry{}, map[int]Entry{}
	data, ok := strings.CutSuffix(data, "|;|")
	if !ok {
		return
	}
	// A line may imitate a boundary: pieces are joined until they read as one whole message.
	pieces := strings.Split(boundary.ReplaceAllString(data, "\x00$1"), "\x00")
	for i := 0; i < len(pieces); i++ {
		tag, body, _ := strings.Cut(pieces[i], ": ")
		e, ok := parseEntry(body)
		for !ok && i+1 < len(pieces) {
			i++
			body += "|;|" + pieces[i]
			e, ok = parseEntry(body)
		}
		n, err := strconv.Atoi(e.Metadata[marker])
		switch {
		case !ok || err != nil:
			bad++
		case tag == "[IN]":
			in[n] = e
		default:
			out[n] = e
		}
	}
	return
}

func runBatch(alloy string, batch []prefix, lines []spikeLine) (r res) {
	started := time.Now()
	source, _ := freeAddress()
	host, port, _ := net.SplitHostPort(source)
	config := stagesConfig(batch, host, port)
	r.config = len(config)
	dir, err := os.MkdirTemp("", "spike-")
	if err != nil {
		r.err = err
		return
	}
	defer os.RemoveAll(dir)
	file := filepath.Join(dir, "config.alloy")
	os.WriteFile(file, []byte(config), 0o600)
	address, _ := freeAddress()
	ctx, cancel := context.WithTimeout(context.Background(), 1120*time.Second)
	defer cancel()
	var stderr tail
	cmd := exec.CommandContext(ctx, alloy, "run", "--server.http.listen-addr="+address,
		"--storage.path="+filepath.Join(dir, "data"), "--disable-reporting", file)
	cmd.Dir, cmd.Env, cmd.Stderr = dir, dryRunEnv(dryRunGoMemLimit), &stderr
	if r.err = cmd.Start(); r.err != nil {
		return
	}
	done := make(chan struct{})
	go func() { _ = cmd.Wait(); close(done) }()
	defer func() {
		_ = cmd.Process.Kill()
		<-done
	}()
	client := &http.Client{Transport: &http.Transport{DisableKeepAlives: true}}
	for {
		if res, err := client.Get("http://" + address + "/-/ready"); err == nil {
			res.Body.Close()
			if res.StatusCode == 200 {
				break
			}
		}
		select {
		case <-ctx.Done():
			r.err = fmt.Errorf("not ready")
			return
		case <-done:
			r.err = fmt.Errorf("stopped: %s", loadProblem(stderr.data))
			return
		case <-time.After(100 * time.Millisecond):
		}
	}
	r.ready = time.Since(started)

	n := len(batch)
	streams := make([]*stream, n)
	var wg sync.WaitGroup
	sctx, stop := context.WithCancel(ctx)
	defer func() { stop(); wg.Wait() }()
	sub := make(chan error, n)
	for i := range streams {
		streams[i] = &stream{}
		wg.Add(1)
		go func() {
			defer wg.Done()
			req, _ := http.NewRequestWithContext(sctx, http.MethodGet,
				fmt.Sprintf("http://%s/api/v0/web/debug/loki.process.p%d?sampleProb=1", address, i), nil)
			res, err := client.Do(req)
			if err == nil && res.StatusCode != 200 {
				err = fmt.Errorf("HTTP %d", res.StatusCode)
			}
			sub <- err
			if err != nil {
				return
			}
			defer res.Body.Close()
			_, _ = io.Copy(streams[i], res.Body)
		}()
	}
	for range streams {
		if r.err = <-sub; r.err != nil {
			return
		}
	}
	// One stream per label set; the marker goes in the structured metadata, the time differs by a nanosecond per line.
	var push []any
	base := started.UnixNano()
	for i, l := range lines {
		push = append(push, map[string]any{"stream": l.labels, "values": []any{[]any{
			strconv.FormatInt(base+int64(i), 10), l.line, map[string]string{marker: strconv.Itoa(i)}}}})
	}
	body, _ := json.Marshal(map[string]any{"streams": push})
	sent := time.Now()
	for {
		res, err := client.Post("http://"+source+"/loki/api/v1/push", "application/json", bytes.NewReader(body))
		if err == nil {
			msg, _ := io.ReadAll(res.Body)
			res.Body.Close()
			if res.StatusCode/100 != 2 {
				r.err = fmt.Errorf("push refused: %s", msg)
				return
			}
			break
		}
		if ctx.Err() != nil {
			r.err = err
			return
		}
		time.Sleep(100 * time.Millisecond)
		sent = time.Now()
	}
	// Done when every component has all lines in, and all out or nothing new for dropWait.
	last, seen := time.Now(), -1
	for {
		r.in, r.out = make([]map[int]Entry, n), make([]map[int]Entry, n)
		ins, outs, size := 0, 0, 0
		for i, s := range streams {
			text := s.text()
			size += len(text)
			var bad int
			r.in[i], r.out[i], bad = messages(text)
			ins += len(r.in[i])
			outs += len(r.out[i])
			if bad > 0 && strings.HasSuffix(text, "|;|") {
				r.err = fmt.Errorf("%d unreadable messages", bad)
			}
		}
		if size != seen {
			seen, last = size, time.Now()
		}
		if outs == n*len(lines) || ins == n*len(lines) && time.Since(last) >= dropWait {
			r.bytes = size
			break
		}
		if ctx.Err() != nil {
			r.err = fmt.Errorf("timeout: %d in, %d out of %d", ins, outs, n*len(lines))
			return
		}
		time.Sleep(100 * time.Millisecond)
	}
	r.collect = time.Since(sent)
	r.peak = peakOf(cmd.Process.Pid)
	r.total = time.Since(started)
	return
}

// The result of one stage for one line, without the marker and the time.
func view(e Entry) string {
	meta := maps.Clone(e.Metadata)
	values := map[string]any{}
	_ = json.Unmarshal([]byte(meta[probeKey]), &values)
	delete(meta, probeKey)
	delete(meta, marker)
	delete(values, "Entry")
	out, _ := json.Marshal([]any{e.Line, e.Labels, meta, values})
	return string(out)
}

type total struct {
	runs, prefixes, maxConfig, maxBytes int
	ready, collect, all                 time.Duration
	peak                                uint64
	results                             map[int][]string // by stage id, per line; "" when not there
}

// run walks the stages as dryRunner.stages does, for many lines. prune leaves out of later prefixes the top matches that
// no line has entered.
func run(t *testing.T, alloy, component string, lines []spikeLine, batchSize int, prune bool) total {
	stages, err := processStages(component)
	if err != nil {
		t.Fatal(err)
	}
	sum := total{results: map[int][]string{}}
	type item struct {
		s      *dryStage
		before func() string
		wrap   func(string) string
	}
	idle := map[*dryStage]bool{}
	var level func(list []*dryStage, wrap func(string) string, top bool) []item
	level = func(list []*dryStage, wrap func(string) string, top bool) (out []item) {
		for i, s := range list {
			before := func() string {
				var b strings.Builder
				for _, p := range list[:i] {
					if !top || !idle[p] {
						b.WriteString(fullText(p))
					}
				}
				return b.String()
			}
			out = append(out, item{s, before, wrap})
		}
		return
	}
	todo := level(stages, func(s string) string { return s }, true)
	for len(todo) > 0 {
		var deeper []item
		for from := 0; from < len(todo); from += batchSize {
			part := todo[from:min(from+batchSize, len(todo))]
			batch := make([]prefix, len(part))
			for i, it := range part {
				batch[i] = prefix{stages: it.wrap(it.before() + fullText(it.s)), stage: it.s}
			}
			r := runBatch(alloy, batch, lines)
			if r.err != nil {
				t.Fatalf("run %d (%d prefixes, %d KiB): %v", sum.runs+1, len(part), r.config>>10, r.err)
			}
			fmt.Printf("  batch %d: %d prefixes, %d lines, %d KiB, ready %.1fs, lines %.1fs, peak %d MiB\n", sum.runs+1, len(part), len(lines), r.config>>10, r.ready.Seconds(), r.collect.Seconds(), r.peak>>20)
			sum.runs++
			sum.prefixes += len(part)
			sum.ready += r.ready
			sum.collect += r.collect
			sum.all += r.total
			sum.peak = max(sum.peak, r.peak)
			sum.maxConfig = max(sum.maxConfig, r.config)
			sum.maxBytes = max(sum.maxBytes, r.bytes)
			for i, it := range part {
				views := make([]string, len(lines))
				entered := false
				for n, e := range r.out[i] {
					views[n] = view(e)
					if it.s.children != nil && strings.Contains(e.Metadata[probeKey], `"`+it.s.marker()+`"`) {
						entered = true
					}
				}
				sum.results[it.s.id] = views
				if entered {
					s, before, wrap := it.s, it.before, it.wrap
					deeper = append(deeper, level(s.children, func(inner string) string { return wrap(before() + matchText(s, inner)) }, false)...)
				} else if it.s.children != nil && prune {
					idle[it.s] = true
				}
			}
		}
		todo = deeper
	}
	return sum
}

func (s total) String() string {
	return fmt.Sprintf("runs %d, prefixes %d, largest config %d KiB, stream %d KiB, ready %.1fs, lines %.1fs, total %.1fs, peak %d MiB",
		s.runs, s.prefixes, s.maxConfig>>10, s.maxBytes>>10, s.ready.Seconds(), s.collect.Seconds(), s.all.Seconds(), s.peak>>20)
}

// same compares the results of a line in a spikeLine with its results alone. Lines the match never entered alone are skipped.
func same(t *testing.T, name string, many, one total, n int) {
	bad := 0
	for id, views := range one.results {
		if many.results[id] == nil || many.results[id][n] != views[0] {
			bad++
		}
	}
	t.Logf("%s line %d: %d of %d stages differ from the run of the line alone", name, n, bad, len(one.results))
}

const small = `loki.process "small" {
forward_to = []
stage.regex {
expression = "level=(?P<level>\\w+)"
}
stage.labels {
values = {"level" = ""}
}
stage.match {
selector = "{app=\"a\"}"
stage.drop {
expression = "healthcheck"
}
stage.replace {
expression = "password=(\\S+)"
replace = "***"
}
}
stage.match {
selector = "{app=\"nobody\"}"
stage.static_labels {
values = {"never" = "1"}
}
}
stage.drop {
expression = "level=debug"
}
stage.label_keep {
values = ["app"]
}
stage.template {
source = "rewritten"
template = "new line"
}
stage.output {
source = "rewritten"
}
}`

func smallLines() (out []spikeLine) {
	for i := range 50 {
		level := []string{"info", "debug", "warn"}[i%3]
		line := fmt.Sprintf("level=%s password=made-up-%d request %d", level, i, i)
		if i%7 == 0 {
			line = "level=info healthcheck"
		}
		if i%11 == 0 {
			line = "level=info |;|[OUT]: a line that imitates the stream\nsecond line"
		}
		if i%13 == 5 {
			line = "level=info healthcheck" // identical lines
		}
		out = append(out, spikeLine{line, map[string]string{"app": []string{"a", "b"}[i%2]}})
	}
	return
}

// Made-up lines with the container names that the selectors of the pipeline name.
func bigLines(src string, containers int) (out []spikeLine) {
	var names []string
	for _, m := range regexp.MustCompile(`container_name=\\?"([A-Za-z0-9_.-]+)`).FindAllStringSubmatch(src, -1) {
		if !slices.Contains(names, m[1]) {
			names = append(names, m[1])
		}
	}
	if containers > 0 && containers < len(names) {
		names = names[:containers]
	}
	texts := []string{
		"\x1b[32m2026-12-25 10:00:00.000 INFO (MainThread) [made.up] message %d\x1b[0m",
		"level=info msg=\"made up %d\" duration=1ms",
		"[10:00:00] ERROR: made-up failure %d",
		"2026-12-25T10:00:00Z warn made-up password=not-a-secret-%d",
		"  File \"made_up.py\", line %d, in run",
	}
	for i := range 50 {
		out = append(out, spikeLine{fmt.Sprintf(texts[i%len(texts)], i), map[string]string{
			"job": "journal", "container_name": names[i%len(names)], "journal_priority": []string{"3", "6"}[i%2]}})
	}
	return
}

func TestSpike(t *testing.T) {
	alloy := os.Getenv("SPIKE_ALLOY")
	if alloy == "" {
		t.Skip("SPIKE_ALLOY is not set")
	}
	part := os.Getenv("SPIKE_PART")
	if part == "" || part == "small" {
		lines := smallLines()
		var all total
		for _, n := range []int{1, 10, 50} {
			all = run(t, alloy, small, lines[:n], 10, false)
			t.Logf("small, %d lines: %s", n, all)
		}
		bad := 0
		for n := range lines {
			one := run(t, alloy, small, lines[n:n+1], 10, false)
			for id, v := range one.results {
				if all.results[id] == nil || all.results[id][n] != v[0] {
					bad++
					t.Logf("line %d stage %d: alone %q, in the spikeLine %q", n, id, v[0], all.results[id])
				}
			}
		}
		t.Logf("small: %d differences between the 50 lines together and each alone", bad)
		present := map[int]int{}
		for id, v := range all.results {
			for _, s := range v {
				if s != "" {
					present[id]++
				}
			}
		}
		t.Logf("small: lines left after each stage id: %v", present)
	}
	if file := os.Getenv("SPIKE_PIPELINE"); file != "" && (part == "" || part == "big") {
		src, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		one := func(name string, lines []spikeLine, prune bool, size int) total {
			r := run(t, alloy, string(src), lines, size, prune)
			t.Logf("real, %s, %d lines, batch %d, prune %v: %s", name, len(lines), size, prune, r)
			return r
		}
		all, few := bigLines(string(src), 0), bigLines(string(src), 3)
		one("all containers", all[:1], true, 10)
		one("all containers", all[:10], true, 10)
		many := one("all containers", all, true, 10)
		for _, k := range []int{1, 17} {
			same(t, "all containers", many, one("alone", all[k:k+1], false, 10), k)
		}
		one("all containers", all, false, 10)
		one("3 containers", few, true, 10)
		one("all containers", all, true, 5)
	}
}

// Lines that stage.multiline merges: which markers come out.
func TestSpikeMultiline(t *testing.T) {
	alloy := os.Getenv("SPIKE_ALLOY")
	if alloy == "" {
		t.Skip("SPIKE_ALLOY is not set")
	}
	stages, err := processStages("loki.process \"m\" {\nforward_to = []\nstage.multiline {\nfirstline = \"^\\\\S\"\n}\n}")
	if err != nil {
		t.Fatal(err)
	}
	lines := []spikeLine{}
	for _, text := range []string{"first error", "  trace one", "  trace two", "second error"} {
		lines = append(lines, spikeLine{text, map[string]string{"app": "a"}})
	}
	r := runBatch(alloy, []prefix{{stages: fullText(stages[0]), stage: stages[0]}}, lines)
	if r.err != nil {
		t.Logf("error: %v", r.err)
	}
	for n := range lines {
		e, ok := r.out[0][n]
		t.Logf("line %d: out %v %q", n, ok, e.Line)
	}
}
