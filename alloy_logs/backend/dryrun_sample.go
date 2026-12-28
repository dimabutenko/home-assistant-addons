package main

// The sample dry run: many lines through the prefixes of dryrun_stages.go, all in one push per temporary Alloy. It takes
// minutes, so it is a job that is started, asked about and cancelled. Jobs are kept in memory only. A job can take the
// lines of the last finished one and its results, to say what a change of the stages did.

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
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

func (r *record) sameEntry(o *record) bool {
	return r.entry.Timestamp == o.entry.Timestamp && r.entry.Line == o.entry.Line && maps.Equal(r.entry.Labels, o.entry.Labels) &&
		maps.Equal(r.entry.Metadata, o.entry.Metadata)
}

// prefixKey names the text of a prefix: equal texts give equal results for the same lines.
type prefixKey = [sha256.Size]byte

// sampleNode is the result of one stage. The lists hold numbers of lines, out and the records are indexed by them.
type sampleNode struct {
	stage    *dryStage
	computed bool
	key      prefixKey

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
		node := &sampleNode{stage: p.stage, key: sha256.Sum256([]byte(p.stages))}
		*nodes = append(*nodes, node)
		out = append(out, sampleItem{prefix: p, node: node, prev: prev, start: start})
		prev = node
	}
	return out
}

// lineResult is what a prefix made of the line n that came into its stage: the line after it (nil: it did not come out)
// and, for a stage.match, whether the selector matched.
type lineResult func(n int, before *record) (*record, bool, error)

// ran reads the results of a temporary Alloy, one per line.
func (it sampleItem) ran(out []*Entry) lineResult {
	return func(n int, _ *record) (*record, bool, error) {
		if out == nil || out[n] == nil {
			return nil, false, nil
		}
		extracted, values, err := takeProbe(out[n])
		if err != nil {
			return nil, false, err
		}
		_, matched := values[it.stage.marker()]
		return &record{*out[n], extracted}, matched, nil
	}
}

// kept are the results of a node of an earlier job with the same prefix.
func kept(node *sampleNode) lineResult {
	return func(n int, _ *record) (*record, bool, error) {
		return node.out[n], !slices.Contains(node.unmatched, n), nil
	}
}

// fill writes the results of a prefix into its node. It returns the items of the stages inside a match that lines have
// entered.
func (it sampleItem) fill(result lineResult) ([]sampleItem, error) {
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
		after, matched, err := result(n, before)
		if err != nil {
			return nil, err
		}
		if after == nil {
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
		if after.equal(before) {
			after = before
		} else {
			node.changed = append(node.changed, n)
		}
		node.out[n] = after
		if match {
			if matched {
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

	// The push of the lines; a comparison sends it again, with the same timestamps.
	body  []byte
	input []*record
	nodes []*sampleNode
	// The finished job this one is compared with; it has no base of its own.
	base *sampleJob
	// The number of temporary Alloys it started.
	alloys int
}

// results are the computed nodes of the job by their prefix. Of equal prefixes (a stage that is not checkable adds no
// text) the first stands for all: it has the result for every line the others can get.
func (job *sampleJob) results() map[prefixKey]*sampleNode {
	out := map[prefixKey]*sampleNode{}
	var walk func([]*sampleNode)
	walk = func(nodes []*sampleNode) {
		for _, node := range nodes {
			if !node.computed {
				continue
			}
			if out[node.key] == nil {
				out[node.key] = node
			}
			walk(node.children)
		}
	}
	walk(job.nodes)
	return out
}

// final is the line n after the last stage; nil: it did not come out.
func (job *sampleJob) final(n int) *record {
	if len(job.nodes) == 0 {
		return job.input[n]
	}
	if last := job.nodes[len(job.nodes)-1]; last.computed {
		return last.out[n]
	}
	return nil
}

// sampleOutcome are the lines that end differently than in the base job.
type sampleOutcome struct {
	Changed    []int `json:"changed"`
	NowDropped []int `json:"nowDropped"`
	NowKept    []int `json:"nowKept"`
}

func (job *sampleJob) outcome() *sampleOutcome {
	out := &sampleOutcome{Changed: []int{}, NowDropped: []int{}, NowKept: []int{}}
	for n := range job.input {
		before, after := job.base.final(n), job.final(n)
		switch {
		case before == nil && after != nil:
			out.NowKept = append(out.NowKept, n)
		case before != nil && after == nil:
			out.NowDropped = append(out.NowDropped, n)
		case before != nil && !before.sameEntry(after):
			out.Changed = append(out.Changed, n)
		}
	}
	return out
}

// sampleRuns runs the prefixes: the stages of the pipeline first, then those inside the matches that lines entered, one
// depth after another. A prefix that is in cache is not run.
func (d *dryRunner) sampleRuns(ctx context.Context, job *sampleJob, todo []sampleItem, cache map[prefixKey]*sampleNode) error {
	lines := len(job.input)
	size := d.batch
	if lines > sampleBigLines {
		size = min(size, sampleBatch)
	}
	for len(todo) > 0 {
		var deeper []sampleItem
		for from, to := 0, 0; from < len(todo); from = to {
			var batch []prefix
			var live []int // the place of an item from `from` in the batch, from 1; 0: it is not run
			for ; to < len(todo) && len(batch) < size; to++ {
				it, place := todo[to], 0
				if cache[it.node.key] == nil && !dead(todo[from:to], it) {
					batch = append(batch, it.prefix)
					place = len(batch)
				}
				live = append(live, place)
			}
			var in, out [][]*Entry
			var stats runStats
			if len(batch) > 0 {
				var err error
				if in, out, stats, err = d.sampleRun(ctx, batch, lines, job.body); err != nil {
					return err
				}
				job.alloys++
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
				for i, it := range todo[from:to] {
					var result lineResult
					if node := cache[it.node.key]; node != nil {
						result = kept(node)
					} else if live[i] > 0 {
						result = it.ran(out[live[i]-1])
					} else {
						result = it.ran(nil)
					}
					inside, err := it.fill(result)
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

func sampleStages(component string) ([]*dryStage, error) {
	stages, err := processStages(component)
	if err == nil && len(stages) > maxSampleRuns {
		err = fail(http.StatusBadRequest, "more than %d stages", maxSampleRuns)
	}
	return stages, err
}

// startSample checks the input and starts the job, which holds the lock of the runner until it ends.
func (d *dryRunner) startSample(component string, lines []sampleLine) (string, error) {
	bad := func(format string, args ...any) error { return fail(http.StatusBadRequest, format, args...) }
	stages, err := sampleStages(component)
	if err != nil {
		return "", err
	}
	if len(lines) == 0 {
		return "", bad("at least one line is needed")
	}
	if len(lines) > maxSampleLines {
		return "", bad("more than %d lines", maxSampleLines)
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
	if err := d.lock(); err != nil {
		return "", err
	}
	return d.launch(stages, &sampleJob{body: body, input: make([]*record, len(lines))})
}

// compareSample starts a job with the lines of the finished job base, to be compared with it.
func (d *dryRunner) compareSample(component, base string) (string, error) {
	stages, err := sampleStages(component)
	if err != nil {
		return "", err
	}
	if err := d.lock(); err != nil {
		return "", err
	}
	d.jobMu.Lock()
	last := d.last
	d.jobMu.Unlock()
	if last == nil || last.id != base {
		d.mu.Unlock()
		return "", fail(http.StatusNotFound, "the previous run is not kept any more")
	}
	return d.launch(stages, &sampleJob{body: last.body, input: slices.Clone(last.input), base: last})
}

// launch starts the job. The caller holds the lock of the runner, which the job releases when it ends.
func (d *dryRunner) launch(stages []*dryStage, job *sampleJob) (string, error) {
	random := make([]byte, 8)
	_, err := rand.Read(random)
	if err == nil {
		err = d.checkMemory()
	}
	if err != nil {
		d.mu.Unlock()
		return "", err
	}
	ctx, cancel := context.WithTimeout(context.Background(), sampleTimeout)
	job.id, job.cancel, job.ended = fmt.Sprintf("%x", random), cancel, make(chan struct{})
	job.state, job.started = stateRunning, time.Now()
	todo := sampleLevel(stages, func(s string) string { return s }, nil, job.input, &job.nodes)
	job.total = len(todo)

	d.jobMu.Lock()
	defer d.jobMu.Unlock()
	var cache map[prefixKey]*sampleNode
	if job.base != nil {
		cache = job.base.results()
		// No chain of jobs: what the base was compared with is not asked about again.
		job.base.base = nil
	}
	job.idle = time.AfterFunc(d.sampleIdle, cancel)
	d.job = job
	go d.runSample(ctx, job, todo, cache)
	return job.id, nil
}

func (d *dryRunner) runSample(ctx context.Context, job *sampleJob, todo []sampleItem, cache map[prefixKey]*sampleNode) {
	defer job.cancel()
	err := d.sampleRuns(ctx, job, todo, cache)

	d.jobMu.Lock()
	defer d.jobMu.Unlock()
	job.idle.Stop()
	switch {
	case err == nil:
		job.state, d.last = stateDone, job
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
		if d.last == job {
			d.last = nil
		}
	})
	log.Printf("INFO: sample dry run %s: %d lines, %d of %d prefixes, %d temporary Alloys, %d ms, peak %d MiB", job.state,
		len(job.input), job.done, job.total, job.alloys, job.duration.Milliseconds(), job.peak>>20)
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
	// Outcome is set when a job with a base is done.
	Outcome *sampleOutcome `json:"outcome,omitempty"`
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
	status := sampleStatus{State: job.state, Error: job.problem, Done: job.done, Total: job.total,
		runStats: runStats{PeakRSS: job.peak, DurationMs: duration.Milliseconds()}, Steps: counts(job.nodes)}
	if job.state == stateDone && job.base != nil {
		status.Outcome = job.outcome()
	}
	return status, nil
}

func (d *dryRunner) sampleLine(id, number string) (stagesResult, error) {
	d.jobMu.Lock()
	defer d.jobMu.Unlock()
	// The lines of the job that the current one is compared with can be read too.
	var job *sampleJob
	if d.job != nil && d.job.base != nil && d.job.base.id == id {
		job = d.job.base
	} else {
		var err error
		if job, err = d.sample(id); err != nil {
			return stagesResult{}, err
		}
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
		// Base is the id of a finished job: its lines are run again.
		Base string `json:"base"`
	}
	err := readRequestOf(w, r, maxSampleBody, &req)
	var id string
	if err == nil {
		req.Component, err = d.expandComponent(req.Component)
	}
	switch {
	case err != nil:
	case req.Base == "":
		id, err = d.startSample(req.Component, req.Lines)
	case len(req.Lines) > 0:
		err = fail(http.StatusBadRequest, "a comparison takes the lines of its base")
	default:
		id, err = d.compareSample(req.Component, req.Base)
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
