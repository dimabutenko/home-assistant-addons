package main

// The sample dry run: many lines through the prefixes of dryrun_stages.go, all in one push per temporary Alloy. It takes
// minutes, so it is a job that is started, asked about and cancelled. The job is kept in memory only.

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"maps"
	"net"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

const (
	maxSampleLines = 50
	// Of all lines together.
	maxSampleBytes = 128 << 10
	// The request holds the lines escaped, their labels and the component.
	maxSampleBody = 1 << 20
	maxSampleRuns = 600
	// Above this number of lines a temporary Alloy gets fewer prefixes, to save memory.
	sampleBigLines = 10
	sampleBatch    = 5

	sampleTimeout    = 10 * time.Minute
	sampleRunTimeout = 60 * time.Second
	// A running job that nobody asks about is cancelled, an ended one is dropped.
	sampleIdle = 60 * time.Second
	sampleKeep = 15 * time.Minute

	// The structured metadata entry that says which line a result belongs to. Its value is one character of lineMarks, the
	// shortest that stage.truncate can be told to keep.
	lineKey   = reserved + "line"
	lineMarks = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
)

const (
	stateRunning   = "running"
	stateDone      = "done"
	stateFailed    = "failed"
	stateCancelled = "cancelled"
)

type sampleLine struct {
	Line   string            `json:"line"`
	Labels map[string]string `json:"labels"`
}

// record is a line between two stages. It is never changed: a stage that leaves a line as it is passes the same record on.
type record struct {
	entry     Entry
	extracted map[string]string
}

func (r *record) equal(o *record) bool {
	return r.entry.Timestamp == o.entry.Timestamp && r.entry.Line == o.entry.Line && maps.Equal(r.entry.Labels, o.entry.Labels) &&
		maps.Equal(r.entry.Metadata, o.entry.Metadata) && maps.Equal(r.extracted, o.extracted)
}

// sampleNode is the result of one stage. The lists hold numbers of lines, out and the records are indexed by them.
type sampleNode struct {
	stage    *dryStage
	computed bool

	reached, changed, dropped, joined, unmatched []int

	out []*record // nil: the line did not come out
	// Of a stage.match with stages: what the entered lines were before it, and its stages.
	entered  []*record
	children []*sampleNode
}

// sampleItem is one prefix to run.
type sampleItem struct {
	prefix
	node *sampleNode
	// The stage before this one in its list; without it the lines of start come in.
	prev  *sampleNode
	start []*record
}

func (it sampleItem) incoming() []*record {
	if it.prev != nil {
		return it.prev.out
	}
	return it.start
}

// dead: the computed stages already tell that no line can reach this one. before are the earlier items of its batch.
func dead(before []sampleItem, it sampleItem) bool {
	for i := len(before) - 1; i >= 0 && it.prev != nil && !it.prev.computed; i-- {
		if before[i].node == it.prev {
			it = before[i]
		}
	}
	// The input of the pipeline is not known before the first run.
	if it.prev == nil && it.outer == nil || it.prev != nil && !it.prev.computed {
		return false
	}
	return !slices.ContainsFunc(it.incoming(), func(r *record) bool { return r != nil })
}

// sampleLevel are the items of the stages of one list, as level.
func sampleLevel(stages []*dryStage, wrap func(string) string, outer []*StageStep, start []*record, nodes *[]*sampleNode) []sampleItem {
	var steps []*StageStep
	var out []sampleItem
	var prev *sampleNode
	for _, p := range level(stages, wrap, &steps, outer) {
		node := &sampleNode{stage: p.stage}
		*nodes = append(*nodes, node)
		out = append(out, sampleItem{prefix: p, node: node, prev: prev, start: start})
		prev = node
	}
	return out
}

// fill writes the results of a prefix, one per line, into its node. It returns the items of the stages inside a match that
// lines have entered.
func (it sampleItem) fill(out []*Entry) ([]sampleItem, error) {
	node, in := it.node, it.incoming()
	node.computed, node.out = true, make([]*record, len(in))
	match := node.stage.children != nil
	if match {
		node.entered = make([]*record, len(in))
	}
	entered := false
	for n, before := range in {
		if before == nil {
			continue
		}
		node.reached = append(node.reached, n)
		if out == nil || out[n] == nil {
			if node.stage.kind == "multiline" {
				node.joined = append(node.joined, n)
			} else {
				node.dropped = append(node.dropped, n)
			}
			// Only a line that the selector matched can get lost in a match.
			if match {
				node.entered[n], entered = before, true
			}
			continue
		}
		extracted, values, err := takeProbe(out[n])
		if err != nil {
			return nil, err
		}
		after := &record{*out[n], extracted}
		if after.equal(before) {
			after = before
		} else {
			node.changed = append(node.changed, n)
		}
		node.out[n] = after
		if match {
			if _, ok := values[node.stage.marker()]; ok {
				node.entered[n], entered = before, true
			} else {
				node.unmatched = append(node.unmatched, n)
			}
		}
	}
	if !entered {
		return nil, nil
	}
	stage, p := node.stage, it.prefix
	return sampleLevel(stage.children, func(inner string) string { return p.wrap(matchText(stage, inner)) },
		append([]*StageStep{p.step}, p.outer...), node.entered, &node.children), nil
}

// joinedIn: the line is lost at this stage because a stage.multiline, this one or one inside, joined it to an earlier one.
func (node *sampleNode) joinedIn(n int) bool {
	return slices.Contains(node.joined, n) || slices.ContainsFunc(node.children, func(c *sampleNode) bool { return c.joinedIn(n) })
}

type sampleStep struct {
	Reached []int `json:"reached"`
	Changed []int `json:"changed"`
	Dropped []int `json:"dropped"`
	Joined  []int `json:"joined"`
	// Unmatched lines reached a stage.match whose selector did not match.
	Unmatched []int         `json:"unmatched"`
	Unchecked string        `json:"unchecked,omitempty"`
	Steps     []*sampleStep `json:"steps,omitempty"`
}

// counts are the answers of the computed stages of one list.
func counts(nodes []*sampleNode) []*sampleStep {
	out := []*sampleStep{}
	for _, node := range nodes {
		if !node.computed {
			break
		}
		s := &sampleStep{Reached: append([]int{}, node.reached...), Changed: append([]int{}, node.changed...), Dropped: []int{},
			Joined: append([]int{}, node.joined...), Unmatched: append([]int{}, node.unmatched...), Unchecked: node.stage.unchecked}
		for _, n := range node.dropped {
			if node.joinedIn(n) {
				s.Joined = append(s.Joined, n)
			} else {
				s.Dropped = append(s.Dropped, n)
			}
		}
		slices.Sort(s.Joined)
		if node.children != nil {
			s.Steps = counts(node.children)
		}
		out = append(out, s)
	}
	return out
}

// lineSteps are the steps of one line, as the one-line run answers them.
func lineSteps(nodes []*sampleNode, n int) []*StageStep {
	out := []*StageStep{}
	for _, node := range nodes {
		if !node.computed || !slices.Contains(node.reached, n) {
			break
		}
		step := &StageStep{Unchecked: node.stage.unchecked, Unmatched: slices.Contains(node.unmatched, n)}
		out = append(out, step)
		if node.children != nil && node.entered[n] != nil {
			step.Steps = lineSteps(node.children, n)
		}
		after := node.out[n]
		if after == nil {
			step.Dropped, step.Joined = true, node.joinedIn(n)
			break
		}
		step.Entry, step.Extracted = &after.entry, after.extracted
	}
	return out
}

// The messages of a debug stream start with their direction; a line may hold the same text.
var boundary = regexp.MustCompile(`\|;\|\[(?:IN|OUT)\]: `)

// sampleStream reads the debug stream of one component: what came in and what came out, per line. The line of a message is
// written as it is, so the pieces between boundaries are joined until they read as one whole message.
func sampleStream(data string, lines int) (in, out []*Entry, ins, outs int) {
	in, out = make([]*Entry, lines), make([]*Entry, lines)
	data, ok := strings.CutSuffix(data, end)
	if !ok {
		return
	}
	var ends []int
	for _, at := range boundary.FindAllStringIndex(data, -1) {
		ends = append(ends, at[0])
	}
	start := 0
	for _, to := range append(ends, len(data)) {
		tag, message, _ := strings.Cut(data[start:to], ": ")
		e, ok := parseEntry(message)
		if !ok {
			continue
		}
		mark := e.Metadata[lineKey]
		n := strings.Index(lineMarks, mark)
		if len(mark) != 1 || n < 0 || n >= lines {
			continue
		}
		start = to + len(end)
		delete(e.Metadata, lineKey)
		switch {
		case tag == "[IN]" && in[n] == nil:
			in[n], ins = &e, ins+1
		case tag == "[OUT]" && out[n] == nil:
			out[n], outs = &e, outs+1
		}
	}
	return
}

// collect pushes the lines and returns, per component and line, what came in and what came out (nil: not there). A run is
// complete when every component has every line in and out, or has them all in and nothing is new for dropWait.
func collect(a *tempAlloy, n, lines int, url string, body []byte) (in, out [][]*Entry, err error) {
	streams, stop, err := subscribe(a, n)
	defer stop()
	if err != nil {
		return nil, nil, err
	}
	if err := pushLines(a, url, body); err != nil {
		return nil, nil, err
	}
	in, out = make([][]*Entry, n), make([][]*Entry, n)
	ins, outs, read := make([]int, n), make([]int, n), make([]int, n)
	last := time.Now()
	for {
		allIn, allOut := 0, 0
		for i, s := range streams {
			if text := s.text(); len(text) != read[i] {
				read[i], last = len(text), time.Now()
				in[i], out[i], ins[i], outs[i] = sampleStream(text, lines)
			}
			allIn += ins[i]
			allOut += outs[i]
		}
		if allOut == n*lines || allIn == n*lines && time.Since(last) >= dropWait {
			return in, out, nil
		}
		select {
		case <-a.ctx.Done():
			return nil, nil, a.ctx.Err()
		case <-time.After(100 * time.Millisecond):
		}
	}
}

func (d *dryRunner) sampleRun(ctx context.Context, batch []prefix, lines int, body []byte) (in, out [][]*Entry, stats runStats, err error) {
	address, err := freeAddress()
	if err != nil {
		return nil, nil, stats, err
	}
	host, port, err := net.SplitHostPort(address)
	if err != nil {
		return nil, nil, stats, err
	}
	stats, err = d.start(ctx, d.sampleAlloyTimeout, stagesConfig(batch, host, port), func(a *tempAlloy) (err error) {
		in, out, err = collect(a, len(batch), lines, "http://"+address+"/loki/api/v1/push", body)
		return err
	})
	return in, out, stats, err
}

// sampleJob is one sample dry run. jobMu of the runner guards what changes while it runs.
type sampleJob struct {
	id     string
	cancel context.CancelFunc
	ended  chan struct{} // closed when the job has ended and released the lock
	idle   *time.Timer

	state, problem string
	done, total    int
	peak           uint64
	started        time.Time
	duration       time.Duration

	input []*record
	nodes []*sampleNode
}

// sampleRuns runs the prefixes: the stages of the pipeline first, then those inside the matches that lines entered, one
// depth after another.
func (d *dryRunner) sampleRuns(ctx context.Context, job *sampleJob, todo []sampleItem, body []byte) error {
	lines := len(job.input)
	size := d.batch
	if lines > sampleBigLines {
		size = min(size, sampleBatch)
	}
	for len(todo) > 0 {
		var deeper []sampleItem
		for from := 0; from < len(todo); from += size {
			part := todo[from:min(from+size, len(todo))]
			var batch []prefix
			live := make([]int, len(part)) // the place of a part in the batch, from 1
			for i, it := range part {
				if !dead(part[:i], it) {
					batch = append(batch, it.prefix)
					live[i] = len(batch)
				}
			}
			var in, out [][]*Entry
			var stats runStats
			if len(batch) > 0 {
				var err error
				if in, out, stats, err = d.sampleRun(ctx, batch, lines, body); err != nil {
					return err
				}
			}
			err := func() error {
				d.jobMu.Lock()
				defer d.jobMu.Unlock()
				job.peak = max(job.peak, stats.PeakRSS)
				for n := range job.input {
					if job.input[n] == nil && len(in) > 0 && in[0][n] != nil {
						e := *in[0][n]
						// Alloy starts the extracted values with the labels.
						job.input[n] = &record{e, maps.Clone(e.Labels)}
					}
				}
				for i, it := range part {
					var results []*Entry
					if live[i] > 0 {
						results = out[live[i]-1]
					}
					inside, err := it.fill(results)
					if err != nil {
						return err
					}
					deeper = append(deeper, inside...)
					job.done++
					if job.total += len(inside); job.total > maxSampleRuns {
						return fail(http.StatusBadRequest, "the lines pass more than %d stages", maxSampleRuns)
					}
				}
				return nil
			}()
			if err != nil {
				return err
			}
		}
		todo = deeper
	}
	return nil
}

// startSample checks the input and starts the job, which holds the lock of the runner until it ends.
func (d *dryRunner) startSample(component string, lines []sampleLine) (string, error) {
	bad := func(format string, args ...any) error { return fail(http.StatusBadRequest, format, args...) }
	stages, err := processStages(component)
	if err != nil {
		return "", err
	}
	if len(lines) == 0 {
		return "", bad("at least one line is needed")
	}
	if len(lines) > maxSampleLines {
		return "", bad("more than %d lines", maxSampleLines)
	}
	if len(stages) > maxSampleRuns {
		return "", bad("more than %d stages", maxSampleRuns)
	}
	total, now := 0, time.Now().UnixNano()
	push := make([]any, len(lines))
	for n, l := range lines {
		if err := checkLine(l.Line, l.Labels); err != nil {
			return "", bad("line %d: %v", n+1, err)
		}
		total += len(l.Line)
		// A stream per line; the times differ to keep the order.
		push[n] = map[string]any{"stream": l.Labels, "values": []any{[]any{
			strconv.FormatInt(now+int64(n), 10), l.Line, map[string]string{lineKey: lineMarks[n : n+1]}}}}
	}
	if total > maxSampleBytes {
		return "", bad("the lines together are longer than %d KiB", maxSampleBytes>>10)
	}
	body, err := json.Marshal(map[string]any{"streams": push})
	if err != nil {
		return "", err
	}
	random := make([]byte, 8)
	if _, err := rand.Read(random); err != nil {
		return "", err
	}

	if err := d.lock(); err != nil {
		return "", err
	}
	if err := d.checkMemory(); err != nil {
		d.mu.Unlock()
		return "", err
	}
	ctx, cancel := context.WithTimeout(context.Background(), sampleTimeout)
	job := &sampleJob{id: fmt.Sprintf("%x", random), cancel: cancel, ended: make(chan struct{}), state: stateRunning,
		started: time.Now(), input: make([]*record, len(lines))}
	todo := sampleLevel(stages, func(s string) string { return s }, nil, job.input, &job.nodes)
	job.total = len(todo)

	d.jobMu.Lock()
	defer d.jobMu.Unlock()
	job.idle = time.AfterFunc(d.sampleIdle, cancel)
	d.job = job
	go d.runSample(ctx, job, todo, body)
	return job.id, nil
}

func (d *dryRunner) runSample(ctx context.Context, job *sampleJob, todo []sampleItem, body []byte) {
	defer job.cancel()
	err := d.sampleRuns(ctx, job, todo, body)

	d.jobMu.Lock()
	defer d.jobMu.Unlock()
	job.idle.Stop()
	switch {
	case err == nil:
		job.state = stateDone
	case errors.Is(ctx.Err(), context.Canceled):
		job.state = stateCancelled
	case errors.Is(ctx.Err(), context.DeadlineExceeded):
		job.state, job.problem = stateFailed, fmt.Sprintf("the dry run did not finish in %s", sampleTimeout)
	default:
		job.state, job.problem = stateFailed, err.Error()
	}
	job.duration = time.Since(job.started)
	time.AfterFunc(d.sampleKeep, func() {
		d.jobMu.Lock()
		defer d.jobMu.Unlock()
		if d.job == job {
			d.job = nil
		}
	})
	log.Printf("INFO: sample dry run %s: %d lines, %d of %d prefixes, %d ms, peak %d MiB", job.state, len(job.input), job.done,
		job.total, job.duration.Milliseconds(), job.peak>>20)
	d.mu.Unlock()
	close(job.ended)
}

// sample returns the job with the id and, while it runs, notes that somebody still asks. The caller holds jobMu.
func (d *dryRunner) sample(id string) (*sampleJob, error) {
	if d.job == nil || d.job.id != id {
		return nil, fail(http.StatusNotFound, "no such dry run")
	}
	if d.job.state == stateRunning {
		d.job.idle.Reset(d.sampleIdle)
	}
	return d.job, nil
}

type sampleStatus struct {
	State string `json:"state"`
	Error string `json:"error"`
	// Done and Total count prefixes; Total grows when lines enter a stage.match.
	Done  int `json:"done"`
	Total int `json:"total"`
	runStats
	Steps []*sampleStep `json:"steps"`
}

func (d *dryRunner) sampleStatus(id string) (sampleStatus, error) {
	d.jobMu.Lock()
	defer d.jobMu.Unlock()
	job, err := d.sample(id)
	if err != nil {
		return sampleStatus{}, err
	}
	duration := job.duration
	if job.state == stateRunning {
		duration = time.Since(job.started)
	}
	return sampleStatus{State: job.state, Error: job.problem, Done: job.done, Total: job.total,
		runStats: runStats{PeakRSS: job.peak, DurationMs: duration.Milliseconds()}, Steps: counts(job.nodes)}, nil
}

func (d *dryRunner) sampleLine(id, number string) (stagesResult, error) {
	d.jobMu.Lock()
	defer d.jobMu.Unlock()
	job, err := d.sample(id)
	if err != nil {
		return stagesResult{}, err
	}
	n, err := strconv.Atoi(number)
	if err != nil || n < 0 || n >= len(job.input) {
		return stagesResult{}, fail(http.StatusNotFound, "no such line")
	}
	result := stagesResult{Steps: lineSteps(job.nodes, n),
		runStats: runStats{PeakRSS: job.peak, DurationMs: job.duration.Milliseconds()}}
	if in := job.input[n]; in != nil {
		result.Input = &in.entry
	}
	return result, nil
}

// cancelSample stops the job and returns when its temporary Alloy is gone.
func (d *dryRunner) cancelSample(id string) (sampleStatus, error) {
	d.jobMu.Lock()
	job, err := d.sample(id)
	d.jobMu.Unlock()
	if err != nil {
		return sampleStatus{}, err
	}
	job.cancel()
	<-job.ended
	return d.sampleStatus(id)
}

func replyDryRun(w http.ResponseWriter, status int, v any, err error) {
	if err != nil {
		replyError(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		log.Print("ERROR: ", err)
	}
}

func (d *dryRunner) serveSampleStart(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Component string       `json:"component"`
		Lines     []sampleLine `json:"lines"`
	}
	err := readRequestOf(w, r, maxSampleBody, &req)
	var id string
	if err == nil {
		id, err = d.startSample(req.Component, req.Lines)
	}
	replyDryRun(w, http.StatusAccepted, map[string]string{"id": id}, err)
}

func (d *dryRunner) serveSample(w http.ResponseWriter, r *http.Request) {
	result, err := d.sampleStatus(r.PathValue("id"))
	replyDryRun(w, http.StatusOK, result, err)
}

func (d *dryRunner) serveSampleLine(w http.ResponseWriter, r *http.Request) {
	result, err := d.sampleLine(r.PathValue("id"), r.PathValue("n"))
	replyDryRun(w, http.StatusOK, result, err)
}

func (d *dryRunner) serveSampleCancel(w http.ResponseWriter, r *http.Request) {
	result, err := d.cancelSample(r.PathValue("id"))
	replyDryRun(w, http.StatusOK, result, err)
}
