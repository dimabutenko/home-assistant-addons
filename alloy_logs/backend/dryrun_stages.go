package main

// The dry run of stages. loki.source.api takes the one line on localhost and hands it to one loki.process per prefix of the
// stages, because Alloy has no result per stage. The results are read from the live debugging streams of those components.

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/grafana/alloy/syntax/ast"
	"github.com/grafana/alloy/syntax/parser"
)

const (
	dryRunBatch = 10
	// The limit of all batches of one run.
	dryRunStagesTimeout = 120 * time.Second
	// How long a line may take from [IN] to [OUT]; Alloy sends its debug stream once a second.
	dropWait = 2500 * time.Millisecond

	// Every prefix holds its stages again, so the config and the time grow with their number. maxRuns limits the prefixes of one
	// run: the stages of the pipeline and those inside the stage.match blocks that the line enters.
	maxStages = 1000
	maxRuns   = 150
	maxLine   = 64 << 10

	// Keys of the dry run among the extracted values.
	reserved = "__dr_"
	probeKey = reserved + "x"
)

// The last stages of every prefix: all extracted values as one structured metadata entry. The template stage gets the whole
// extracted map, and a source that no label has keeps stage.structured_metadata from moving a label.
const probe = `stage.template {
source   = "` + probeKey + `"
template = "{{ toJson . }}"
}
stage.structured_metadata {
values = {"` + probeKey + `" = "` + probeKey + `"}
}
`

var labelName = regexp.MustCompile(`^[a-zA-Z_][a-zA-Z0-9_]*$`)

// Stages whose effect is random, depends on other lines or is not part of the entry. A dry run lets the line through.
var uncheckable = map[string]string{
	"limit":    "a rate limit depends on the other lines",
	"sampling": "sampling is random",
	"metrics":  "it changes only metrics",
	"tenant":   "the tenant is not part of the entry",
}

type dryStage struct {
	id        int
	kind      string
	text      string   // the block; empty when it is left out of the run
	head      []string // stage.match with stages: its other statements
	children  []*dryStage
	unchecked string
}

// stageBlocks returns the `stage.*` blocks of a body.
func stageBlocks(body ast.Body) []*ast.BlockStmt {
	var out []*ast.BlockStmt
	for _, stmt := range body {
		if b, ok := stmt.(*ast.BlockStmt); ok && len(b.Name) == 2 && b.Name[0] == "stage" {
			out = append(out, b)
		}
	}
	return out
}

func attribute(body ast.Body, name string) *ast.AttributeStmt {
	for _, stmt := range body {
		if a, ok := stmt.(*ast.AttributeStmt); ok && a.Name.Name == name {
			return a
		}
	}
	return nil
}

func literalString(body ast.Body, name string) (string, bool) {
	a := attribute(body, name)
	if a == nil {
		return "", false
	}
	l, ok := a.Value.(*ast.LiteralExpr)
	if !ok {
		return "", false
	}
	s, err := strconv.Unquote(l.Value)
	return s, err == nil
}

// The one line needs no real wait for the next one.
func shortMultiline(src string, b *ast.BlockStmt) string {
	start, end := span(b)
	const wait = `"100ms"`
	if a := attribute(b.Body, "max_wait_time"); a != nil {
		from, to := span(a.Value)
		return src[start:from] + wait + src[to:end]
	}
	return src[start:end-1] + "\nmax_wait_time = " + wait + "\n}"
}

func dryStageOf(src string, b *ast.BlockStmt, count *int) (*dryStage, error) {
	if b.Label != "" {
		return nil, fail(http.StatusBadRequest, "a stage has no label")
	}
	if *count++; *count > maxStages {
		return nil, fail(http.StatusBadRequest, "more than %d stages", maxStages)
	}
	start, end := span(b)
	s := &dryStage{id: *count, kind: b.Name[1], text: src[start:end]}
	switch s.kind {
	case "multiline":
		s.text = shortMultiline(src, b)
	case "geoip":
		if db, ok := literalString(b.Body, "db"); !ok {
			s.text, s.unchecked = "", "the database is not named by a plain path"
		} else if _, err := os.Stat(db); err != nil {
			s.text, s.unchecked = "", "the database file is not there"
		}
	case "match":
		children := stageBlocks(b.Body)
		if len(children) == 0 {
			break
		}
		for _, stmt := range b.Body {
			if inner, ok := stmt.(*ast.BlockStmt); ok && len(inner.Name) == 2 && inner.Name[0] == "stage" {
				continue
			}
			from, to := span(stmt)
			s.head = append(s.head, src[from:to])
		}
		for _, c := range children {
			child, err := dryStageOf(src, c, count)
			if err != nil {
				return nil, err
			}
			s.children = append(s.children, child)
		}
	default:
		if reason, ok := uncheckable[s.kind]; ok {
			s.text, s.unchecked = "", reason
		}
	}
	return s, nil
}

// processStages reads the stages of the one loki.process that src must be.
func processStages(src string) ([]*dryStage, error) {
	bad := func(format string, args ...any) error { return fail(http.StatusBadRequest, format, args...) }
	tree, err := parser.ParseFile("component.alloy", []byte(src))
	if err != nil {
		return nil, bad("the component cannot be parsed: %v", err)
	}
	var component *ast.BlockStmt
	if len(tree.Body) == 1 {
		component, _ = tree.Body[0].(*ast.BlockStmt)
	}
	if component == nil || strings.Join(component.Name, ".") != "loki.process" {
		return nil, bad("one loki.process component is needed")
	}
	if strings.Contains(src, reserved) {
		return nil, bad("names starting with %s are used by the dry run", reserved)
	}
	var out []*dryStage
	count := 0
	for i, b := range stageBlocks(component.Body) {
		var ref string
		ast.Walk(outsideRefs{&ref}, b.Body)
		if ref != "" {
			return nil, bad("stage %d refers to %s: a dry run has no other components", i+1, ref)
		}
		s, err := dryStageOf(src, b, &count)
		if err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, nil
}

// matchText is a stage.match with the given inner stages. Its first stage marks that the selector matched.
func matchText(s *dryStage, inner string) string {
	return fmt.Sprintf("stage.match {\n%s\nstage.template {\nsource = \"%s\"\ntemplate = \"1\"\n}\n%s}\n",
		strings.Join(s.head, "\n"), s.marker(), inner)
}

func (s *dryStage) marker() string { return reserved + "m" + strconv.Itoa(s.id) }

func fullText(s *dryStage) string {
	if s.children == nil {
		if s.text == "" {
			return ""
		}
		return s.text + "\n"
	}
	var inner strings.Builder
	for _, c := range s.children {
		inner.WriteString(fullText(c))
	}
	return matchText(s, inner.String())
}

// prefix is the pipeline up to and including one stage.
type prefix struct {
	stages string
	stage  *dryStage
	step   *StageStep // where its result goes
	// Of a stage inside a match: that match and the one around it, and so on.
	outer []*StageStep
	// wrap puts stages in the place of this one.
	wrap func(string) string
}

// level are the prefixes of the stages of one list, the pipeline or the inside of a match.
func level(stages []*dryStage, wrap func(string) string, steps *[]*StageStep, outer []*StageStep) []prefix {
	var out []prefix
	before := ""
	for _, s := range stages {
		step := &StageStep{Unchecked: s.unchecked}
		*steps = append(*steps, step)
		head := before
		before += fullText(s)
		out = append(out, prefix{stages: wrap(before), stage: s, step: step, outer: outer,
			wrap: func(inner string) string { return wrap(head + inner) }})
	}
	return out
}

func stagesConfig(batch []prefix, host string, port string) string {
	var b strings.Builder
	receivers := make([]string, len(batch))
	for i := range batch {
		receivers[i] = fmt.Sprintf("loki.process.p%d.receiver", i)
	}
	// The gRPC server of the source would listen on every address by default.
	fmt.Fprintf(&b, "livedebugging {\nenabled = true\n}\nloki.source.api \"in\" {\nhttp {\nlisten_address = %q\nlisten_port = %s\n}\n"+
		"grpc {\nlisten_address = %q\nlisten_port = 0\n}\n"+
		// Every run gets the same line: a time of its own per run would look like a change of a stage.
		"use_incoming_timestamp = true\nforward_to = [%s]\n}\n", host, port, host, strings.Join(receivers, ", "))
	for i, p := range batch {
		fmt.Fprintf(&b, "loki.process \"p%d\" {\nforward_to = []\n%s%s}\n", i, p.stages, probe)
	}
	return b.String()
}

// Entry is a log line with what Alloy keeps with it.
type Entry struct {
	Timestamp string            `json:"timestamp"`
	Line      string            `json:"line"`
	Labels    map[string]string `json:"labels"`
	Metadata  map[string]string `json:"metadata"`
}

// labelSet reads `{a="x", b="y"}`.
func labelSet(s string) (map[string]string, bool) {
	s, ok := strings.CutPrefix(s, "{")
	if !ok {
		return nil, false
	}
	s, ok = strings.CutSuffix(s, "}")
	if !ok {
		return nil, false
	}
	out := map[string]string{}
	for s != "" {
		name, rest, ok := strings.Cut(s, "=")
		quoted, err := strconv.QuotedPrefix(rest)
		// The name check keeps a part of a quoted value from passing as a set.
		if !ok || err != nil || name == "" || strings.ContainsAny(name, `"{}, `) {
			return nil, false
		}
		out[name], err = strconv.Unquote(quoted)
		if err != nil {
			return nil, false
		}
		s = rest[len(quoted):]
		if s != "" {
			if s, ok = strings.CutPrefix(s, ", "); !ok {
				return nil, false
			}
		}
	}
	return out, true
}

// parseEntry reads a debug message after its "[IN]: " or "[OUT]: ". The line is written as it is, so the parts after it are
// searched from the end.
func parseEntry(message string) (Entry, bool) {
	var e Entry
	rest, ok := strings.CutPrefix(message, "timestamp: ")
	if !ok {
		return e, false
	}
	e.Timestamp, rest, ok = strings.Cut(rest, ", entry: ")
	if !ok {
		return e, false
	}
	const meta, labels = ", structured_metadata: ", ", labels: "
	for at := strings.LastIndex(rest, meta); at >= 0; at = strings.LastIndex(rest[:at], meta) {
		e.Metadata = map[string]string{}
		if json.Unmarshal([]byte(rest[at+len(meta):]), &e.Metadata) != nil {
			continue
		}
		head := rest[:at]
		for l := strings.LastIndex(head, labels); l >= 0; l = strings.LastIndex(head[:l], labels) {
			if set, ok := labelSet(head[l+len(labels):]); ok {
				e.Line, e.Labels = head[:l], set
				return e, true
			}
		}
	}
	return e, false
}

const (
	inStart  = "[IN]: "
	outStart = "|;|[OUT]: "
	end      = "|;|"
)

// parseStream reads the debug stream of one component after one line: its [IN] message and, unless the line was dropped, its [OUT].
func parseStream(data string) (in, out *Entry) {
	body, ok := strings.CutPrefix(data, inStart)
	if !ok || !strings.HasSuffix(body, end) {
		return nil, nil
	}
	body = strings.TrimSuffix(body, end)
	// The line may look like the start of [OUT]: only a split with two whole messages counts.
	for at := strings.LastIndex(body, outStart); at >= 0; at = strings.LastIndex(body[:at], outStart) {
		first, ok1 := parseEntry(body[:at])
		second, ok2 := parseEntry(body[at+len(outStart):])
		if ok1 && ok2 {
			return &first, &second
		}
	}
	if e, ok := parseEntry(body); ok {
		in = &e
	}
	return in, nil
}

type stream struct {
	mu   sync.Mutex
	data bytes.Buffer
}

func (s *stream) Write(p []byte) (int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.data.Write(p)
}

func (s *stream) text() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.data.String()
}

// subscribe opens the debug streams of the components p0 to p<n-1>. stop ends them; it must be called.
func subscribe(a *tempAlloy, n int) (streams []*stream, stop func(), err error) {
	ctx, cancel := context.WithCancel(a.ctx)
	var wg sync.WaitGroup
	stop = func() {
		cancel()
		wg.Wait()
	}
	streams = make([]*stream, n)
	// Alloy answers a debug request with its first flush, after it has subscribed: only then the lines may be sent.
	subscribed := make(chan error, n)
	for i := range streams {
		streams[i] = &stream{}
		wg.Add(1)
		go func() {
			defer wg.Done()
			req, err := http.NewRequestWithContext(ctx, http.MethodGet,
				fmt.Sprintf("%s/api/v0/web/debug/loki.process.p%d?sampleProb=1", a.base, i), nil)
			var res *http.Response
			if err == nil {
				res, err = a.client.Do(req)
			}
			if err == nil && res.StatusCode != http.StatusOK {
				res.Body.Close()
				err = fmt.Errorf("HTTP %d of the debug stream", res.StatusCode)
			}
			subscribed <- err
			if err != nil {
				return
			}
			defer res.Body.Close()
			_, _ = io.Copy(streams[i], res.Body) // ends with cancel
		}()
	}
	for range streams {
		if e := <-subscribed; e != nil && err == nil {
			err = e
		}
	}
	return streams, stop, err
}

func pushLines(a *tempAlloy, url string, body []byte) error {
	// The source may start to listen a moment after Alloy is ready.
	for {
		req, err := http.NewRequestWithContext(a.ctx, http.MethodPost, url, bytes.NewReader(body))
		if err != nil {
			return err
		}
		req.Header.Set("Content-Type", "application/json")
		res, err := a.client.Do(req)
		if err == nil {
			message, _ := io.ReadAll(io.LimitReader(res.Body, 1<<10))
			res.Body.Close()
			if res.StatusCode/100 != 2 {
				return fail(http.StatusUnprocessableEntity, "Alloy refused the line: %s", strings.TrimSpace(string(message)))
			}
			return nil
		}
		select {
		case <-a.ctx.Done():
			return a.ctx.Err()
		case <-time.After(100 * time.Millisecond):
		}
	}
}

// send pushes the line to the source and returns, per component, what came in and what came out (nil: dropped).
func send(a *tempAlloy, n int, push string, body []byte) ([]*Entry, []*Entry, error) {
	streams, stop, err := subscribe(a, n)
	defer stop()
	if err != nil {
		return nil, nil, err
	}
	if err := pushLines(a, push, body); err != nil {
		return nil, nil, err
	}

	in, out := make([]*Entry, n), make([]*Entry, n)
	var allIn time.Time
	for {
		ins, outs := 0, 0
		for i, s := range streams {
			if out[i] == nil {
				in[i], out[i] = parseStream(s.text())
			}
			if in[i] != nil {
				ins++
			}
			if out[i] != nil {
				outs++
			}
		}
		if outs == n {
			return in, out, nil
		}
		if ins == n {
			if allIn.IsZero() {
				allIn = time.Now()
			} else if time.Since(allIn) >= dropWait {
				return in, out, nil
			}
		}
		select {
		case <-a.ctx.Done():
			return nil, nil, a.ctx.Err()
		case <-time.After(100 * time.Millisecond):
		}
	}
}

// StageStep is the entry after one stage.
type StageStep struct {
	Dropped bool `json:"dropped,omitempty"`
	// Entry is not set for a dropped line.
	*Entry
	Extracted map[string]string `json:"extracted,omitempty"`
	// Unmatched: the selector of this stage.match did not match, its stages did not run.
	Unmatched bool `json:"unmatched,omitempty"`
	// Joined: stage.multiline added the line to an earlier one. Only in a sample, with Dropped.
	Joined bool `json:"joined,omitempty"`
	// Unchecked says why the effect of the stage is not shown; the line is taken to pass it.
	Unchecked string `json:"unchecked,omitempty"`
	// Steps are those of the stages inside a stage.match that the line entered.
	Steps []*StageStep `json:"steps,omitempty"`
}

type stagesResult struct {
	// Input is the line as Alloy received it, before the first stage.
	Input *Entry `json:"input,omitempty"`
	// Steps end with the stage that drops the line.
	Steps []*StageStep `json:"steps"`
	runStats
}

// takeProbe removes the entry of the probe from a result. It returns the extracted values that are strings and all of them,
// the markers of the matches included.
func takeProbe(e *Entry) (map[string]string, map[string]any, error) {
	values := map[string]any{}
	if err := json.Unmarshal([]byte(e.Metadata[probeKey]), &values); err != nil {
		return nil, nil, fmt.Errorf("no extracted values in the result: %w", err)
	}
	delete(e.Metadata, probeKey)
	extracted := map[string]string{}
	for name, v := range values {
		if s, ok := v.(string); ok && name != "Entry" && !strings.HasPrefix(name, reserved) {
			extracted[name] = s
		}
	}
	return extracted, values, nil
}

// fill writes the result of a prefix into its step. It reports whether its stage is a match with stages the line entered.
func fill(p prefix, out *Entry) (bool, error) {
	if out == nil {
		p.step.Dropped = true
		for _, match := range p.outer {
			match.Dropped, match.Entry, match.Extracted = true, nil, nil
		}
		return p.stage.children != nil, nil
	}
	extracted, values, err := takeProbe(out)
	if err != nil {
		return false, err
	}
	p.step.Entry, p.step.Extracted = out, extracted
	if p.stage.children == nil {
		return false, nil
	}
	_, matched := values[p.stage.marker()]
	p.step.Unmatched = !matched
	return matched, nil
}

// cut removes the steps after the one that drops the line.
func cut(steps []*StageStep) []*StageStep {
	for i, s := range steps {
		s.Steps = cut(s.Steps)
		if s.Dropped {
			return steps[:i+1]
		}
	}
	return steps
}

// checkLine refuses an input line that a dry run cannot take.
func checkLine(line string, labels map[string]string) error {
	bad := func(format string, args ...any) error { return fail(http.StatusBadRequest, format, args...) }
	if len(line) > maxLine {
		return bad("the line is longer than %d KiB", maxLine>>10)
	}
	// loki.source.api drops a line without labels and says nothing.
	if len(labels) == 0 {
		return bad("at least one label is needed")
	}
	if len(labels) > maxLabels {
		return bad("more than %d labels", maxLabels)
	}
	for name := range labels {
		if !labelName.MatchString(name) || strings.HasPrefix(name, "__") {
			return bad("%q cannot be a label of a log line", name)
		}
	}
	return nil
}

func (d *dryRunner) stages(ctx context.Context, component, line string, labels map[string]string) (stagesResult, error) {
	result := stagesResult{Steps: []*StageStep{}}
	stages, err := processStages(component)
	if err != nil {
		return result, err
	}
	if err := checkLine(line, labels); err != nil {
		return result, err
	}
	todo := level(stages, func(s string) string { return s }, &result.Steps, nil)
	if len(todo) == 0 {
		return result, nil
	}
	body, err := json.Marshal(map[string]any{"streams": []any{map[string]any{
		"stream": labels,
		"values": [][]string{{strconv.FormatInt(time.Now().UnixNano(), 10), line}},
	}}})
	if err != nil {
		return result, err
	}

	if err := d.lock(); err != nil {
		return result, err
	}
	defer d.mu.Unlock()
	ctx, cancel := context.WithTimeout(ctx, dryRunStagesTimeout)
	defer cancel()
	lost := map[*StageStep]bool{} // the matches in which a stage has dropped the line
	// The stages of the pipeline run first, then those inside the matches that the line entered, one depth after another.
	for runs := 0; len(todo) > 0; {
		if runs += len(todo); runs > maxRuns {
			return result, fail(http.StatusBadRequest, "the line passes more than %d stages", maxRuns)
		}
		var deeper []prefix
		for from := 0; from < len(todo); from += d.batch {
			batch := todo[from:min(from+d.batch, len(todo))]
			in, out, stats, err := d.batchRun(ctx, batch, body)
			result.PeakRSS = max(result.PeakRSS, stats.PeakRSS)
			result.DurationMs += stats.DurationMs
			if ctx.Err() == context.DeadlineExceeded {
				return result, fail(http.StatusGatewayTimeout, "the dry run did not finish in %s", dryRunStagesTimeout)
			}
			if err != nil {
				return result, err
			}
			dropped := false
			for i, p := range batch {
				if result.Input == nil {
					result.Input = in[i]
					result.Input.Metadata = map[string]string{}
				}
				// A stage behind the dropping one tells nothing, and nor does a match it might be.
				if dropped {
					break
				}
				if p.outer != nil && lost[p.outer[0]] {
					continue
				}
				entered, err := fill(p, out[i])
				if err != nil {
					return result, err
				}
				if entered {
					match := p.stage
					deeper = append(deeper, level(match.children, func(inner string) string { return p.wrap(matchText(match, inner)) },
						&p.step.Steps, append([]*StageStep{p.step}, p.outer...))...)
				}
				switch {
				case !p.step.Dropped:
				case p.outer == nil:
					dropped = true
				default:
					lost[p.outer[0]] = true
				}
			}
			// The later stages of the pipeline never see a dropped line. Deeper down the prefixes belong to several matches.
			if dropped {
				break
			}
		}
		todo = deeper
	}
	result.Steps = cut(result.Steps)
	return result, nil
}

func (d *dryRunner) batchRun(ctx context.Context, batch []prefix, body []byte) (in, out []*Entry, stats runStats, err error) {
	address, err := freeAddress()
	if err != nil {
		return nil, nil, stats, err
	}
	host, port, err := net.SplitHostPort(address)
	if err != nil {
		return nil, nil, stats, err
	}
	stats, err = d.start(ctx, d.timeout, stagesConfig(batch, host, port), func(a *tempAlloy) (err error) {
		in, out, err = send(a, len(batch), "http://"+address+"/loki/api/v1/push", body)
		return err
	})
	return in, out, stats, err
}

func (d *dryRunner) serveStages(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Component string            `json:"component"`
		Line      string            `json:"line"`
		Labels    map[string]string `json:"labels"`
	}
	err := readRequest(w, r, &req)
	var result stagesResult
	if err == nil {
		req.Component, err = d.expandComponent(req.Component)
	}
	if err == nil {
		result, err = d.stages(r.Context(), req.Component, req.Line, req.Labels)
	}
	if err != nil {
		replyError(w, err)
		return
	}
	log.Printf("INFO: dry run of %d stages: %d ms, peak %d MiB", len(result.Steps), result.DurationMs, result.PeakRSS>>20)
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	if err := json.NewEncoder(w).Encode(result); err != nil {
		log.Print("ERROR: ", err)
	}
}
