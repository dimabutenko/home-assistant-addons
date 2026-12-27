package main

// The path of a line on the debugger page: the chains source -> loki.relabel* -> loki.process of the recorded component,
// the debug messages of the sources and their join with the step messages (docs/tasks/70-debug-path.md). The messages
// hold real log lines: no error text holds content of them.

import (
	"bytes"
	"errors"
	"maps"
	"strconv"
	"strings"
	"time"
)

const tenantLabel = "__tenant_id__"

// The sources with a path, by component name.
var sourceKinds = map[string]ruleSetKind{
	"loki.source.journal": journalRules,
	"loki.source.api":     apiRules,
	"loki.source.syslog":  syslogRules,
}

// pathSet is one component of a chain with the rules it runs.
type pathSet struct {
	Component string `json:"component"`
	// RulesOf is the component which holds the rule blocks, when that is another one.
	RulesOf string   `json:"rulesOf,omitempty"`
	Rules   []string `json:"rules"`
	// Unknown is the first rule which cannot be replayed, Error why.
	Unknown int    `json:"unknown,omitempty"`
	Error   string `json:"error,omitempty"`
}

// debugPath is what was read from the files at Record. It is not changed afterwards.
type debugPath struct {
	Sources []string `json:"sources"`
	// Components are the sources and loki.relabel of the chains, each one before those it forwards to.
	Components []pathSet `json:"components"`
	// Chains are the component ids from a source to the last one before the loki.process.
	Chains [][]string `json:"chains"`
	// Ends are the components in front of which the path ends.
	Ends []string `json:"ends"`

	chains [][]ruleSet // as Chains
	// watched is the text of the loki.process and of every component which was read for the path.
	watched map[string]string
}

// refTargets are the components whose export an attribute of c refers to.
func refTargets(c Component, attr, export string) []string {
	var out []string
	for _, r := range c.Refs {
		if r.Attr == attr && r.Export == export {
			out = append(out, r.Target)
		}
	}
	return out
}

// buildPath follows forward_to backwards from the loki.process.
func buildPath(files map[string][]byte, process string) *debugPath {
	byID := map[string]Component{}
	upstream := map[string][]string{}
	for _, f := range parseFiles(files) {
		for _, c := range f.Components {
			byID[c.ID] = c
			for _, target := range refTargets(c, "forward_to", "receiver") {
				upstream[target] = append(upstream[target], c.ID)
			}
		}
	}

	p := &debugPath{
		Sources: []string{}, Components: []pathSet{}, Chains: [][]string{}, Ends: []string{},
		watched: map[string]string{},
	}
	watch := func(id string) { p.watched[id] = byID[id].Raw }
	watch(process)

	ends := map[string]bool{}
	visiting := map[string]bool{process: true}
	var walk func(id string, tail []string)
	walk = func(id string, tail []string) {
		for _, up := range upstream[id] {
			if visiting[up] {
				continue
			}
			watch(up)
			chain := append([]string{up}, tail...)
			switch name := byID[up].Name; {
			case name == "loki.relabel":
				visiting[up] = true
				walk(up, chain)
				delete(visiting, up)
			case strings.HasPrefix(name, "loki.source."):
				if _, ok := sourceKinds[name]; ok {
					p.Chains = append(p.Chains, chain)
					break
				}
				fallthrough
			default:
				if !ends[up] {
					ends[up] = true
					p.Ends = append(p.Ends, up)
				}
			}
		}
	}
	walk(process, nil)

	sets := map[string]ruleSet{}
	described := map[string]pathSet{}
	setOf := func(id string) ruleSet {
		if set, ok := sets[id]; ok {
			return set
		}
		c := byID[id]
		kind, isSource := sourceKinds[c.Name]
		holder, rules, elsewhere := c, c.Rules, false
		if !isSource {
			kind = relabelRules
		} else {
			rules = nil
			for _, a := range c.Args {
				if a.Name != "relabel_rules" {
					continue
				}
				targets := refTargets(c, "relabel_rules", "rules")
				if len(targets) == 1 {
					holder = byID[targets[0]]
					rules = holder.Rules
					watch(holder.ID)
				} else {
					elsewhere = true
				}
			}
		}
		set := ruleSet{component: id, kind: kind, rules: decodeRules(rules)}
		if elsewhere {
			set.rules = []relabelRule{{err: errors.New("the rules are not those of one component in these files")}}
		}
		d := pathSet{Component: id, Rules: []string{}}
		if holder.ID != id {
			d.RulesOf = holder.ID
		}
		for _, r := range rules {
			d.Rules = append(d.Rules, r.Raw)
		}
		for i, r := range set.rules {
			if r.err != nil {
				d.Unknown, d.Error = i+1, r.err.Error()
				break
			}
		}
		sets[id], described[id] = set, d
		return set
	}

	listed := map[string]bool{}
	for _, chain := range p.Chains {
		var of []ruleSet
		for _, id := range chain {
			of = append(of, setOf(id))
		}
		p.chains = append(p.chains, of)
	}
	// By depth: the sources first, then what they forward to.
	for depth, more := 0, true; more; depth++ {
		more = false
		for _, chain := range p.Chains {
			if depth >= len(chain) {
				continue
			}
			more = true
			if id := chain[depth]; !listed[id] {
				listed[id] = true
				p.Components = append(p.Components, described[id])
				if depth == 0 {
					p.Sources = append(p.Sources, id)
				}
			}
		}
	}
	return p
}

// splitSourceMessages cuts the debug stream of a source at |;|. A line may hold that text, so the quoted fields of a
// message are stepped over.
func splitSourceMessages(data []byte, atEOF bool) (int, []byte, error) {
	quoted := false
	for i := 0; i < len(data); i++ {
		switch {
		case quoted && data[i] == '\\':
			i++
		case data[i] == '"':
			quoted = !quoted
		case !quoted && bytes.HasPrefix(data[i:], []byte("|;|")):
			return i + 3, data[:i], nil
		}
	}
	if atEOF {
		return len(data), nil, nil // a message which was cut off
	}
	return 0, nil, nil
}

// sourceRead is what a source says about one entry it has read.
type sourceRead struct {
	time string
	at   int64 // ns
	line string
	// original is the input of the relabel rules, mapped what is forwarded; dropped: nothing is.
	original, mapped map[string]string
	dropped          bool
}

var errSourceFormat = errors.New("not a message of a source")

// cursor reads a text from its beginning.
type cursor struct {
	rest string
	bad  bool
}

func (c *cursor) skip(prefix string) bool {
	rest, ok := strings.CutPrefix(c.rest, prefix)
	if ok {
		c.rest = rest
	}
	return ok
}

func (c *cursor) need(prefix string) {
	if !c.skip(prefix) {
		c.bad = true
	}
}

// quoted reads a Go string literal. Bytes which are not UTF-8 become what the JSON of the step stream makes of them.
func (c *cursor) quoted() string {
	literal, err := strconv.QuotedPrefix(c.rest)
	if err != nil {
		c.bad = true
		return ""
	}
	text, err := strconv.Unquote(literal)
	if err != nil {
		c.bad = true
	}
	c.rest = c.rest[len(literal):]
	return string([]rune(text))
}

// labels reads `{name="value", ...}`, as labels.Labels and model.LabelSet print themselves.
func (c *cursor) labels() map[string]string {
	out := map[string]string{}
	c.need("{")
	for !c.bad && !c.skip("}") {
		var name string
		if strings.HasPrefix(c.rest, `"`) {
			name = c.quoted()
		} else if i := strings.IndexByte(c.rest, '='); i >= 0 {
			name, c.rest = c.rest[:i], c.rest[i:]
		}
		c.need("=")
		out[name] = c.quoted()
		c.skip(", ")
	}
	return out
}

func parseSourceMessage(message string) (sourceRead, error) {
	var m sourceRead
	c := cursor{rest: message}
	c.need("[IN] New Log: ")
	if c.skip("Format=") {
		c.quoted()
		c.need(" ")
	}
	c.need("TS=")
	m.time = c.quoted()
	c.need("\n  Message: ")
	m.line = c.quoted()
	c.need("\n  Labels:\n")
	if c.skip("  - Dropped:  ") {
		m.dropped = true
		_, c.rest, _ = strings.Cut(c.rest, "\n")
	} else {
		c.need("  - Mapped:   ")
		m.mapped = c.labels()
		c.need("\n")
	}
	c.need("  - Original: ")
	m.original = c.labels()
	at, err := time.Parse(time.RFC3339Nano, m.time)
	if c.bad || err != nil {
		return sourceRead{}, errSourceFormat
	}
	m.at = at.UnixNano()
	return m, nil
}

// followed is a source message taken through one chain.
type followed struct {
	steps []ruleStep
	// end is the labels at the input of the loki.process, nil when the replay cannot tell them.
	end     map[string]string
	dropped *ruleRef
	// confirmed: the source itself says that it dropped, so no steps will come.
	confirmed        bool
	differs, noRules bool
}

// followChain replays the rules of a chain. The rules of the source are checked against what it says it forwarded, and
// the chain goes on with that.
func followChain(sets []ruleSet, m sourceRead) followed {
	source := replay(sets[:1], m.original)
	out := followed{steps: source.steps}
	known := source.err == nil
	if m.dropped {
		out.dropped, out.confirmed, out.differs = source.dropped, true, known && source.dropped == nil
		if out.dropped == nil {
			out.dropped = &ruleRef{sets[0].component, 0}
		}
		return out
	}
	if known {
		mapped := maps.Clone(m.mapped)
		delete(mapped, tenantLabel)
		if source.dropped != nil || !maps.Equal(source.forwarded[0], mapped) {
			// The raw push route of loki.source.api forwards what it was given.
			if sets[0].kind == apiRules && maps.Equal(m.mapped, m.original) {
				out.noRules, out.steps = true, []ruleStep{}
			} else {
				out.differs = true
			}
		}
	}
	rest := replay(sets[1:], m.mapped)
	out.steps = append(out.steps, rest.steps...)
	switch {
	case rest.err != nil:
	case rest.dropped != nil:
		out.dropped = rest.dropped
	case len(rest.forwarded) > 0:
		out.end = rest.forwarded[len(rest.forwarded)-1]
	default:
		out.end = m.mapped
	}
	return out
}

// joinKey is what a source message and the steps of its entry have in common.
type joinKey struct {
	at   int64
	line string
}

// take removes and returns the entry with the best rank, the oldest of those; nil when none has one above 0.
func take(waiting map[joinKey][]*recordEntry, key joinKey, rank func(*recordEntry) int) *recordEntry {
	list := waiting[key]
	best, at := 0, -1
	for i, e := range list {
		if r := rank(e); r > best {
			best, at = r, i
		}
	}
	if at < 0 {
		return nil
	}
	e := list[at]
	drop(waiting, key, e)
	return e
}

func drop(waiting map[joinKey][]*recordEntry, key joinKey, e *recordEntry) {
	list := waiting[key]
	for i := range list {
		if list[i] == e {
			list = append(list[:i:i], list[i+1:]...)
			break
		}
	}
	if len(list) == 0 {
		delete(waiting, key)
	} else {
		waiting[key] = list
	}
}

// joined compares what was replayed with the steps of the entry, which has both now; rec.mu is held.
func (e *recordEntry) joined() {
	switch {
	case e.Dropped != nil:
		e.Dropped, e.Differs = nil, true // it arrived after all
	case e.end != nil && !maps.Equal(e.end, e.input):
		e.Differs = true
	}
	e.end, e.input = nil, nil
}

// addSource takes one message of the stream of a source: one entry for each chain which begins there.
func (rec *recorder) addSource(component string, message []byte) error {
	m, err := parseSourceMessage(string(message))
	if err != nil {
		return err
	}
	rec.mu.Lock()
	path := rec.path
	rec.mu.Unlock()

	var chains []int
	var results []followed
	for i, chain := range path.Chains {
		if chain[0] == component {
			chains = append(chains, i)
			results = append(results, followChain(path.chains[i], m))
		}
	}

	rec.mu.Lock()
	defer rec.mu.Unlock()
	now := time.Now().UnixMilli()
	key := joinKey{m.at, m.line}
	// Those which arrive first: a dropped one must not take their steps.
	for _, dropped := range []bool{false, true} {
		for i, f := range results {
			if (f.dropped != nil) != dropped {
				continue
			}
			var e *recordEntry
			if !f.confirmed {
				e = take(rec.waitSource, key, func(e *recordEntry) int {
					if f.end != nil && maps.Equal(f.end, e.input) {
						return 2
					}
					return 1
				})
			}
			isNew := e == nil
			if isNew {
				e = &recordEntry{ID: rec.nextID, Time: m.time, Line: cutRunes(m.line, recordLineCut), key: key}
				rec.nextID++
				rec.entries = append(rec.entries, e)
			}
			e.Source, e.Dropped, e.NoRules, e.Differs = component, f.dropped, f.noRules, f.differs
			e.end, e.source, e.chain = f.end, message, chains[i]
			e.size += len(message)
			rec.size += len(message)
			if isNew {
				rec.touch(e, now)
				if !f.confirmed {
					rec.waitSteps[key] = append(rec.waitSteps[key], e)
				}
			} else {
				e.joined()
				rec.seq++
				e.seq = rec.seq // not At: the line is as silent as before
			}
		}
	}
	rec.evict(now)
	return nil
}

// lineRules is what every rule did to the line of a source message, beginning with what the source read (rule 0).
func (p *debugPath) lineRules(chain int, message []byte) []ruleStep {
	m, err := parseSourceMessage(string(message))
	if err != nil {
		return []ruleStep{}
	}
	read := ruleStep{ruleRef: ruleRef{Component: p.Chains[chain][0]}, Labels: m.original}
	return append([]ruleStep{read}, followChain(p.chains[chain], m).steps...)
}
