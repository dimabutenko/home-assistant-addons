package main

// The comparison of the raw fields scheme: a temporary Alloy runs the old wiring of the source, another one the new wiring, both
// with a loki.echo in the place of the old receivers. loki.echo logs every entry it gets, so nothing is missed. The journal is the
// real one; syslog and push get generated messages on free localhost ports, because their ports belong to the live Alloy.

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net"
	"net/http"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/grafana/alloy/syntax/ast"
	"github.com/grafana/alloy/syntax/parser"
)

const (
	echoID = "loki.echo.compare"
	// The journal of this long ago is read, whatever max_age of the source says.
	journalAge = "1h"
	// Fewer compared journal entries prove nothing.
	minJournal = 20
	// Entries of one side; the journal is read from the oldest one.
	maxEntries = 3000
	// No new entry for this long: all are there.
	quietWait = 3 * time.Second
	// The collection of one side ends at this time even when entries still arrive.
	collectLimit = 20 * time.Second
	// Lines with this text carry no time of their own.
	rawFormatLine = "alloy-compare-raw"
)

// echoLog collects the entries from the JSON log of a temporary Alloy.
type echoLog struct {
	mu      sync.Mutex
	partial []byte
	entries []Entry
	last    time.Time
}

func (l *echoLog) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.partial = append(l.partial, p...)
	for {
		line, rest, ok := bytes.Cut(l.partial, []byte("\n"))
		if !ok {
			return len(p), nil
		}
		l.partial = rest
		var m struct {
			Msg       string `json:"msg"`
			Component string `json:"component_id"`
			Labels    string `json:"labels"`
			Entry     string `json:"entry"`
			Timestamp string `json:"entry_timestamp"`
			Metadata  string `json:"structured_metadata"`
		}
		if len(l.entries) >= maxEntries || json.Unmarshal(line, &m) != nil || m.Component != echoID || m.Msg != "received log entry" {
			continue
		}
		e := Entry{Timestamp: m.Timestamp, Line: m.Entry}
		// A label set that cannot be read stays as text, so it still differs from another one.
		if e.Labels, ok = labelSet(m.Labels); !ok {
			e.Labels = map[string]string{"": m.Labels}
		}
		if json.Unmarshal([]byte(m.Metadata), &e.Metadata) != nil {
			e.Metadata = map[string]string{"": m.Metadata}
		}
		l.entries, l.last = append(l.entries, e), time.Now()
	}
}

func (l *echoLog) state() (int, time.Time) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return len(l.entries), l.last
}

// Comparison says whether the old receivers get the same entries with the new wiring.
type Comparison struct {
	Matched bool   `json:"matched"`
	Reason  string `json:"reason,omitempty"`
	// Entries of each side and those compared (the journal only compares the time both sides have read).
	Old      int `json:"old"`
	New      int `json:"new"`
	Compared int `json:"compared"`
}

func entryKey(e Entry) string {
	if strings.Contains(e.Line, rawFormatLine) {
		e.Timestamp = ""
	}
	data, _ := json.Marshal(e) // the keys of the maps are sorted
	return string(data)
}

func timeOf(e Entry) time.Time {
	t, _ := time.Parse(time.RFC3339Nano, e.Timestamp)
	return t
}

// inside keeps the entries strictly inside the time span that both sides have: they start and stop reading at different moments.
func inside(a, b []Entry) ([]Entry, []Entry) {
	bounds := func(entries []Entry) (first, last time.Time) {
		for i, e := range entries {
			t := timeOf(e)
			if i == 0 || t.Before(first) {
				first = t
			}
			if i == 0 || t.After(last) {
				last = t
			}
		}
		return
	}
	firstA, lastA := bounds(a)
	firstB, lastB := bounds(b)
	from, to := firstA, lastA
	if firstB.After(from) {
		from = firstB
	}
	if lastB.Before(to) {
		to = lastB
	}
	cut := func(entries []Entry) []Entry {
		var out []Entry
		for _, e := range entries {
			if t := timeOf(e); t.After(from) && t.Before(to) {
				out = append(out, e)
			}
		}
		return out
	}
	return cut(a), cut(b)
}

// compareEntries: want is the number of entries the old wiring must give at least; with window only the common time is compared.
func compareEntries(old, new []Entry, want int, window bool) Comparison {
	c := Comparison{Old: len(old), New: len(new)}
	if window {
		old, new = inside(old, new)
	}
	c.Compared = len(old)
	count := map[string]int{}
	for _, e := range old {
		count[entryKey(e)]++
	}
	for _, e := range new {
		count[entryKey(e)]--
	}
	var missing, extra []string
	for key, n := range count {
		switch {
		case n > 0:
			missing = append(missing, key)
		case n < 0:
			extra = append(extra, key)
		}
	}
	sort.Strings(missing)
	sort.Strings(extra)
	short := func(s string) string {
		if len(s) > 500 {
			return strings.ToValidUTF8(s[:500], "") + "…"
		}
		return s
	}
	switch {
	case len(missing) > 0 && len(extra) > 0:
		c.Reason = "entries differ; old: " + short(missing[0]) + "; new: " + short(extra[0])
	case len(missing) > 0:
		c.Reason = fmt.Sprintf("%d entries are missing with the new wiring, such as %s", len(missing), short(missing[0]))
	case len(extra) > 0:
		c.Reason = fmt.Sprintf("%d entries appear only with the new wiring, such as %s", len(extra), short(extra[0]))
	case len(old) < want:
		c.Reason = fmt.Sprintf("too few entries to compare: %d, at least %d are needed", len(old), want)
	default:
		c.Matched = true
	}
	return c
}

type testInput struct {
	// send delivers the generated messages; nil: the source reads by itself.
	send func(ctx context.Context, client *http.Client) error
}

// inputFor changes the source of a temporary config so that it takes a test input, and returns that input. The edits are relative
// to the file the source is in.
func inputFor(s Component, rules []Rule, notes *[]string) ([]edit, testInput, error) {
	bad := func(format string, args ...any) error { return fail(http.StatusUnprocessableEntity, format, args...) }
	set := func(a Arg, has bool, end int, name, value string) edit {
		if has {
			return edit{a.Start, a.End, value}
		}
		return edit{end - 1, end - 1, "\n" + name + " = " + value + "\n"}
	}
	var edits []edit
	switch s.Name {
	case journalSource:
		age, has := argOf(s.Args, "max_age")
		return []edit{set(age, has, s.End, "max_age", strconv.Quote(journalAge))}, testInput{}, nil

	case apiSource:
		address, err := freeAddress()
		if err != nil {
			return nil, testInput{}, err
		}
		host, port, err := net.SplitHostPort(address)
		if err != nil {
			return nil, testInput{}, err
		}
		for _, name := range []string{"http", "grpc"} {
			if a, has := argOf(s.Args, name); has {
				edits = append(edits, edit{a.Start, a.End, ""})
			}
		}
		incoming, has := argOf(s.Args, "use_incoming_timestamp")
		edits = append(edits, set(incoming, has, s.End, "use_incoming_timestamp", "true"),
			edit{s.End - 1, s.End - 1, fmt.Sprintf("\nhttp {\nlisten_address = %q\nlisten_port = %s\n}\n"+
				"grpc {\nlisten_address = %q\nlisten_port = 0\n}\n", host, port, host)})
		return edits, testInput{send: func(ctx context.Context, client *http.Client) error {
			return push(ctx, client, "http://"+address+"/loki/api/v1/push", ruleSets(rules))
		}}, nil

	case syslogSource:
		type listener struct{ protocol, format, address string }
		var listeners []listener
		for _, a := range s.Args {
			if a.Name != "listener" {
				continue
			}
			text := func(name, def string) (string, error) {
				v, has := argOf(a.Args, name)
				if !has {
					return def, nil
				}
				value, err := strconv.Unquote(v.Raw)
				if err != nil {
					return "", bad("%s of a listener is not a plain string", name)
				}
				return value, nil
			}
			protocol, err := text("protocol", "tcp")
			if err != nil {
				return nil, testInput{}, err
			}
			format, err := text("syslog_format", "rfc5424")
			if err != nil {
				return nil, testInput{}, err
			}
			address, err := freeAddress()
			if err != nil {
				return nil, testInput{}, err
			}
			listeners = append(listeners, listener{protocol, format, address})
			at, has := argOf(a.Args, "address")
			edits = append(edits, set(at, has, a.End, "address", strconv.Quote(address)))
			if tls, has := argOf(a.Args, "tls_config"); has {
				edits = append(edits, edit{tls.Start, tls.End, ""})
			}
			if format != "raw" {
				incoming, has := argOf(a.Args, "use_incoming_timestamp")
				edits = append(edits, set(incoming, has, a.End, "use_incoming_timestamp", "true"))
			}
		}
		if len(listeners) == 0 {
			return nil, testInput{}, bad("the source has no listener")
		}
		*notes = append(*notes, "compared on generated syslog messages, not on real traffic")
		return edits, testInput{send: func(ctx context.Context, _ *http.Client) error {
			for _, l := range listeners {
				if err := sendSyslog(ctx, l.protocol, l.address, syslogMessages(l.format)); err != nil {
					return err
				}
			}
			return nil
		}}, nil
	}
	return nil, testInput{}, bad("this source cannot be compared")
}

// syslogMessages cover the header fields, structured data and a message that has next to none of them.
func syslogMessages(format string) []string {
	switch format {
	case "rfc3164":
		return []string{
			"<34>Jan  2 03:04:05 myhost su[230]: failed for root",
			"<13>Jan  2 03:04:06 router kernel: link is up",
			"<191>Jan  2 03:04:07 a b",
		}
	case "raw":
		return []string{rawFormatLine + " one", rawFormatLine + " two key=value", rawFormatLine + " <13> three"}
	}
	return []string{
		`<34>1 2026-01-02T03:04:05.000001Z myhost su 230 ID47 [origin@123 ip="192.0.2.1" software="test"] failed for root`,
		"<13>1 2026-01-02T03:04:06.000002Z router kernel - - - link is up",
		"<191>1 2026-01-02T03:04:07.000003Z 192.0.2.7 app 1 - - debug message",
		"<13>1 2026-01-02T03:04:08.000004Z - - - - - a message without header fields",
	}
}

func sendSyslog(ctx context.Context, protocol, address string, messages []string) error {
	wait := func() error {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(100 * time.Millisecond):
			return nil
		}
	}
	if protocol == "udp" {
		// A datagram sent before the source listens is lost: wait until the port is taken.
		for {
			free, err := net.ListenPacket("udp", address)
			if err != nil {
				break
			}
			free.Close()
			if err := wait(); err != nil {
				return err
			}
		}
	}
	var conn net.Conn
	for {
		var err error
		if conn, err = net.Dial(protocol, address); err == nil {
			break
		}
		if err := wait(); err != nil {
			return err
		}
	}
	defer conn.Close()
	for _, m := range messages {
		if protocol != "udp" {
			m += "\n"
		}
		if _, err := conn.Write([]byte(m)); err != nil {
			return err
		}
	}
	return nil
}

var (
	quotedName   = regexp.MustCompile(`"([a-zA-Z_][a-zA-Z0-9_]*)"`)
	plainLiteral = regexp.MustCompile(`^[a-zA-Z0-9_.-]+$`)
)

// ruleSets are label sets made from the rules, so that rules which keep only certain clients let test lines through: every label
// a rule reads is set, to each plain alternative of its regex.
func ruleSets(rules []Rule) []map[string]string {
	values := map[string][]string{}
	kept := map[string]string{}
	for _, r := range rules {
		sources, _ := argOf(r.Args, "source_labels")
		var names []string
		for _, m := range quotedName.FindAllStringSubmatch(sources.Raw, -1) {
			if !strings.HasPrefix(m[1], "__") {
				names = append(names, m[1])
				if _, ok := values[m[1]]; !ok {
					values[m[1]] = nil
				}
			}
		}
		raw, _ := argOf(r.Args, "regex")
		regex, err := strconv.Unquote(raw.Raw)
		if err != nil || len(names) != 1 {
			continue
		}
		action, _ := argOf(r.Args, "action")
		for _, v := range strings.Split(regex, "|") {
			if !plainLiteral.MatchString(v) {
				continue
			}
			values[names[0]] = append(values[names[0]], v)
			if _, ok := kept[names[0]]; !ok && action.Raw == `"keep"` {
				kept[names[0]] = v
			}
		}
	}
	if len(values) == 0 {
		return nil
	}
	names := make([]string, 0, len(values))
	for name := range values {
		names = append(names, name)
	}
	sort.Strings(names)
	base := func() map[string]string {
		set := map[string]string{}
		for _, name := range names {
			if set[name] = kept[name]; set[name] == "" {
				set[name] = "test"
			}
		}
		return set
	}
	out := []map[string]string{base()}
	for _, name := range names {
		for _, v := range values[name] {
			set := base()
			set[name] = v
			out = append(out, set)
		}
	}
	return out
}

// push sends label sets a client may use; the third one is unlikely to get a label from any rules.
func push(ctx context.Context, client *http.Client, url string, more []map[string]string) error {
	sets := []map[string]string{
		{"job": "test"},
		{"job": "test", "host": "myhost", "level": "error", "app": "app", "service_name": "svc", "instance": "i1"},
		{"alloy_compare_other": "x"},
	}
	sets = append(sets, more...)
	streams := []any{}
	for i, set := range sets {
		streams = append(streams, map[string]any{"stream": set, "values": [][]any{
			{strconv.FormatInt(int64(1767323045000000000+i), 10), fmt.Sprintf("test line %d", i), map[string]string{"meta": "m"}},
		}})
	}
	body, err := json.Marshal(map[string]any{"streams": streams})
	if err != nil {
		return err
	}
	for {
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(body))
		if err != nil {
			return err
		}
		req.Header.Set("Content-Type", "application/json")
		res, err := client.Do(req)
		if err == nil {
			res.Body.Close()
			if res.StatusCode/100 != 2 {
				return fail(http.StatusUnprocessableEntity, "Alloy refused the test lines: %s", res.Status)
			}
			return nil
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(100 * time.Millisecond):
		}
	}
}

// onlyRefs refuses a component that needs another one, apart from the named arguments: a temporary config has no others.
func onlyRefs(id, text string, apart ...string) error {
	tree, err := parser.ParseFile("component.alloy", []byte(text))
	if err != nil || len(tree.Body) != 1 {
		return fail(http.StatusUnprocessableEntity, "%s cannot be parsed", id)
	}
	block, ok := tree.Body[0].(*ast.BlockStmt)
	if !ok {
		return fail(http.StatusUnprocessableEntity, "%s cannot be parsed", id)
	}
	var ref string
next:
	for _, stmt := range block.Body {
		if a, ok := stmt.(*ast.AttributeStmt); ok {
			for _, name := range apart {
				if a.Name.Name == name {
					continue next
				}
			}
		}
		ast.Walk(outsideRefs{&ref}, stmt)
	}
	if ref != "" {
		return fail(http.StatusUnprocessableEntity, "%s refers to %s and cannot be compared", id, ref)
	}
	return nil
}

// componentText is the text of a component with arguments replaced; edits are relative to the file.
func componentText(data []byte, c Component, edits []edit) string {
	for i := range edits {
		edits[i].start -= c.Start
		edits[i].end -= c.Start
	}
	return string(applyEdits(data[c.Start:c.End], edits))
}

// usedRules are the components the relabel_rules of the source come from, without their own outputs.
func usedRules(config map[string][]byte, files []File, source Component) (string, error) {
	var b strings.Builder
	seen := map[string]bool{}
	for _, ref := range source.Refs {
		if ref.Attr != "relabel_rules" || seen[ref.Target] {
			continue
		}
		seen[ref.Target] = true
		file, c, _ := findComponent(files, ref.Target)
		var edits []edit
		for _, name := range []string{"forward_to", "targets"} {
			if a, has := argOf(c.Args, name); has {
				edits = append(edits, edit{a.Start, a.End, "[]"})
			}
		}
		if err := onlyRefs(c.ID, c.Raw, "forward_to", "targets"); err != nil {
			return "", err
		}
		b.WriteString(componentText(config[file.Name], c, edits) + "\n")
	}
	return b.String(), nil
}

// wiring builds the temporary config of one side: config holds the files of that side.
func wiring(config map[string][]byte, s *rawScheme, changed bool, notes *[]string) (string, testInput, error) {
	files := parseFiles(config)
	file, source, ok := findComponent(files, s.source.ID)
	if !ok {
		return "", testInput{}, fmt.Errorf("the source is not in the changed files")
	}
	if err := onlyRefs(source.ID, source.Raw, "forward_to", "relabel_rules"); err != nil {
		return "", testInput{}, err
	}
	var rulesRead []Rule
	for _, ref := range source.Refs {
		if _, c, found := findComponent(files, ref.Target); found && ref.Attr == "relabel_rules" {
			rulesRead = append(rulesRead, c.Rules...)
		}
	}
	edits, input, err := inputFor(source, rulesRead, notes)
	if err != nil {
		return "", testInput{}, err
	}
	toEcho := "[" + echoID + ".receiver]"
	var others string
	if changed {
		// The new file as it would be saved, with the echo in the place of the old receivers.
		_, _, strip, unmark := rawNames(s.kind, source.Label)
		last := "loki.relabel." + strip
		if s.kind.marker {
			last = "loki.process." + unmark
		}
		f, end, ok := findComponent(files, last)
		forward, has := argOf(end.Args, "forward_to")
		if !ok || !has {
			return "", testInput{}, fmt.Errorf("the strip step is not in the changed files")
		}
		others = string(applyEdits(config[f.Name], []edit{{forward.Start, forward.End, toEcho}}))
		// The references to the new components are not needed again.
		var user []Ref
		for _, ref := range source.Refs {
			if to, _, _ := findComponent(files, ref.Target); to.Name != s.newFile {
				user = append(user, ref)
			}
		}
		source.Refs = user
	} else {
		forward, has := argOf(source.Args, "forward_to")
		if !has {
			return "", testInput{}, fmt.Errorf("the source has no forward_to")
		}
		edits = append(edits, edit{forward.Start, forward.End, toEcho})
	}
	used, err := usedRules(config, files, source)
	if err != nil {
		return "", testInput{}, err
	}
	// Without a destination a Windows service writes its log to the event log.
	return "logging {\nlevel = \"info\"\nformat = \"json\"\ndestination = \"stderr\"\n}\nloki.echo \"compare\" {}\n" +
		componentText(config[file.Name], source, edits) + "\n" + used + others, input, nil
}

// collect runs one side and returns what reaches the echo.
func (d *dryRunner) collect(ctx context.Context, config string, input testInput) ([]Entry, runStats, error) {
	echo := &echoLog{}
	stats, err := d.startLogging(ctx, config, echo, func(a *tempAlloy) error {
		started := time.Now()
		if input.send != nil {
			if err := input.send(a.ctx, a.client); err != nil {
				return err
			}
		}
		sent := time.Now()
		for {
			n, last := echo.state()
			if last.Before(sent) {
				last = sent
			}
			if n >= maxEntries || time.Since(last) >= quietWait || time.Since(started) >= collectLimit {
				return nil
			}
			select {
			case <-a.ctx.Done():
				return a.ctx.Err()
			case <-time.After(100 * time.Millisecond):
			}
		}
	})
	echo.mu.Lock()
	defer echo.mu.Unlock()
	return echo.entries, stats, err
}

// compareRaw runs both wirings; changed are all files of the folder after the change.
func (d *dryRunner) compareRaw(ctx context.Context, config, changed map[string][]byte, s *rawScheme) (Comparison, runStats, error) {
	var total runStats
	if err := d.lock(); err != nil {
		return Comparison{}, total, err
	}
	defer d.mu.Unlock()
	var sides [2][]Entry
	for i, files := range []map[string][]byte{config, changed} {
		var notes []string
		text, input, err := wiring(files, s, i == 1, &notes)
		if err != nil {
			return Comparison{}, total, err
		}
		if i == 0 {
			s.notes = append(s.notes, notes...)
		}
		entries, stats, err := d.collect(ctx, text, input)
		total.PeakRSS = max(total.PeakRSS, stats.PeakRSS)
		total.DurationMs += stats.DurationMs
		if err != nil {
			return Comparison{}, total, err
		}
		sides[i] = entries
	}
	want := 1
	switch s.source.Name {
	case journalSource:
		want = minJournal
	case apiSource:
		s.notes = append(s.notes, "compared on generated push requests, not on real traffic")
	case syslogSource:
		// The syslog source drops nothing, so every message must be there.
		want = 0
		listeners := s.source.Args
		for _, a := range listeners {
			if a.Name == "listener" {
				format, _ := argOf(a.Args, "syslog_format")
				name, _ := strconv.Unquote(format.Raw)
				want += len(syslogMessages(name))
			}
		}
	}
	return compareEntries(sides[0], sides[1], want, s.source.Name == journalSource), total, nil
}

type rawFileChange struct {
	Name    string `json:"name"`
	Base    string `json:"base,omitempty"` // none: a new file
	Content string `json:"content"`
}

type rawResult struct {
	// Files are what PUT /api/file takes, the new file first.
	Files      []rawFileChange `json:"files"`
	Comparison Comparison      `json:"comparison"`
	Notes      []string        `json:"notes,omitempty"`
	runStats
}

// raw builds the change of one source, validates it and compares it. Nothing is saved.
func (d *dryRunner) raw(ctx context.Context, s *saver, id string) (rawResult, error) {
	var result rawResult
	config, err := readDir(s.configDir)
	if err != nil {
		return result, fmt.Errorf("cannot read the config folder: %w", err)
	}
	for name := range config {
		if strings.HasPrefix(name, ".") || name == generatedFile {
			delete(config, name)
		}
	}
	scheme, err := buildRaw(config, id)
	if err != nil {
		return result, err
	}
	changes := []*change{}
	names := []string{}
	for name := range scheme.changed {
		if name != scheme.newFile {
			names = append(names, name)
		}
	}
	sort.Strings(names)
	for _, name := range append([]string{scheme.newFile}, names...) {
		content := string(scheme.changed[name])
		file := rawFileChange{Name: name, Content: content}
		if name != scheme.newFile {
			file.Base = hashOf(config[name])
		}
		result.Files = append(result.Files, file)
		changes = append(changes, &change{Name: name, Base: file.Base, Content: &content})
	}
	staged, err := s.stage(changes)
	if err != nil {
		return result, err
	}
	if err := s.validate(staged); err != nil {
		return result, err
	}
	changed := map[string][]byte{}
	for name, data := range config {
		changed[name] = data
	}
	for name, data := range scheme.changed {
		changed[name] = data
	}
	result.Comparison, result.runStats, err = d.compareRaw(ctx, config, changed, scheme)
	result.Notes = scheme.notes
	return result, err
}

func (d *dryRunner) serveRaw(s *saver) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Source string `json:"source"`
		}
		err := readRequest(w, r, &req)
		var result rawResult
		if err == nil {
			result, err = d.raw(r.Context(), s, req.Source)
		}
		if err != nil {
			replyError(w, err)
			return
		}
		c := result.Comparison
		log.Printf("INFO: raw fields comparison: matched %t, %d and %d entries, %d ms, peak %d MiB",
			c.Matched, c.Old, c.New, result.DurationMs, result.PeakRSS>>20)
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		if err := json.NewEncoder(w).Encode(result); err != nil {
			log.Print("ERROR: ", err)
		}
	}
}
