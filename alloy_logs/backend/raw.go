package main

// The raw fields scheme of task 30: a source copies the fields it sees before its rules into raw_* labels, a probe shows them and a
// strip step removes them in front of the old receivers. This file builds the changed files as text and takes the change back to the
// exact old bytes. Nothing is saved here.

import (
	"bytes"
	"fmt"
	"net/http"
	"sort"
	"strings"
)

const (
	rawPrefix = "raw_"
	// The label that keeps a syslog entry without labels alive in loki.relabel.
	rawMarker = "alloy_raw_marker"

	journalSource = "loki.source.journal"
	syslogSource  = "loki.source.syslog"
	apiSource     = "loki.source.api"
)

type rawKind struct {
	short string // in component and file names
	regex string // the labelmap of the fields
	// marker: the source forwards entries without labels, so the strip step must not drop them. The journal and api sources drop
	// them themselves (Alloy 1.23.0), and loki.relabel drops them the same way.
	marker bool
	// first: the fields are copied before the rules of the source. The labels of a push client are ordinary ones which the rules
	// change; the __ fields of the other sources stay until the rules end.
	first bool
}

var rawKinds = map[string]rawKind{
	journalSource: {short: "journal", regex: "__journal_(.*)"},
	syslogSource:  {short: "syslog", regex: "__syslog_(.*)", marker: true},
	apiSource:     {short: "api", regex: "(.*)", first: true},
}

// rawScheme is the change of one source.
type rawScheme struct {
	source     Component
	kind       rawKind
	sourceFile string
	newFile    string
	// changed are the files after the change, the new one among them.
	changed map[string][]byte
	notes   []string
}

type edit struct {
	start, end int
	text       string
}

// applyEdits replaces ranges that do not overlap.
func applyEdits(data []byte, edits []edit) []byte {
	sort.Slice(edits, func(i, j int) bool { return edits[i].start < edits[j].start })
	var b bytes.Buffer
	at := 0
	for _, e := range edits {
		b.Write(data[at:e.start])
		b.WriteString(e.text)
		at = e.end
	}
	b.Write(data[at:])
	return b.Bytes()
}

func argOf(args []Arg, name string) (Arg, bool) {
	for _, a := range args {
		if a.Name == name {
			return a, true
		}
	}
	return Arg{}, false
}

func findComponent(files []File, id string) (File, Component, bool) {
	for _, f := range files {
		for _, c := range f.Components {
			if c.ID == id {
				return f, c, true
			}
		}
	}
	return File{}, Component{}, false
}

func rawNames(kind rawKind, label string) (rules, probe, strip, unmark string) {
	base := rawPrefix + kind.short + "_" + label
	return base + "_rules", base + "_probe", base + "_strip", base + "_unmark"
}

// rawRule copies the fields the source sees into raw_* labels.
func rawRule(kind rawKind) string {
	return fmt.Sprintf("  rule {\n    action      = \"labelmap\"\n    regex       = %q\n    replacement = \"%s$1\"\n  }\n",
		kind.regex, rawPrefix)
}

// addedRule is what is put into a rules component of the user; removeRaw looks for exactly this text.
func addedRule(kind rawKind, eol string) string {
	return strings.ReplaceAll("  // Added by the add-on: the raw fields.\n"+rawRule(kind), "\n", eol)
}

// rawFile is the new file of the scheme. receivers is the old forward_to of the source, as written there; ownRules is for a source
// without rules, which gets a component of its own.
func rawFile(kind rawKind, id, label, receivers string, ownRules bool) string {
	rules, probe, strip, unmark := rawNames(kind, label)
	var b strings.Builder
	fmt.Fprintf(&b, "// Added by the add-on: the raw fields of %s. It is removed from the add-on's page, not by hand.\n\n", id)
	if ownRules {
		fmt.Fprintf(&b, "loki.relabel %q {\n  forward_to = []\n\n%s}\n\n", rules, rawRule(kind))
	}
	fmt.Fprintf(&b, "loki.process %q {\n  forward_to = []\n}\n\n", probe)
	next := receivers
	if kind.marker {
		next = "[loki.process." + unmark + ".receiver]"
	}
	// Every entry has other raw fields, so a large cache would only hold memory.
	fmt.Fprintf(&b, "loki.relabel %q {\n  forward_to     = %s\n  max_cache_size = 100\n\n", strip, next)
	if kind.marker {
		fmt.Fprintf(&b, "  rule {\n    target_label = %q\n    replacement  = \"1\"\n  }\n\n", rawMarker)
	}
	fmt.Fprintf(&b, "  rule {\n    action = \"labeldrop\"\n    regex  = \"%s.*\"\n  }\n}\n", rawPrefix)
	if kind.marker {
		fmt.Fprintf(&b, "\nloki.process %q {\n  forward_to = %s\n\n  stage.label_drop {\n    values = [%q]\n  }\n}\n",
			unmark, receivers, rawMarker)
	}
	return b.String()
}

func eolOf(data []byte) string {
	if bytes.Contains(data, []byte("\r\n")) {
		return "\r\n"
	}
	return "\n"
}

// ownLine returns where the line of offset starts, if only spaces come before it there.
func ownLine(data []byte, offset int) (int, bool) {
	start := bytes.LastIndexByte(data[:offset], '\n') + 1
	return start, len(bytes.TrimSpace(data[start:offset])) == 0
}

// rulesOf is the component whose rules the source uses. Rules may be added to it only when nothing else uses it.
func rulesOf(files []File, source Component, expr string) (File, Component, error) {
	bad := func(format string, args ...any) error { return fail(http.StatusUnprocessableEntity, format, args...) }
	id, ok := strings.CutSuffix(expr, ".rules")
	file, c, found := findComponent(files, id)
	if !ok || !found || !withRules[c.Name] {
		return file, c, bad("relabel_rules of %s is not the rules of one component", source.ID)
	}
	for _, f := range files {
		for _, other := range f.Components {
			for _, ref := range other.Refs {
				if ref.Target == id && (other.ID != source.ID || ref.Attr != "relabel_rules") {
					return file, c, bad("%s is used by %s too: its rules cannot be changed for one source", id, other.ID)
				}
			}
		}
	}
	return file, c, nil
}

// buildRaw makes the changed files for one source.
func buildRaw(config map[string][]byte, id string) (*rawScheme, error) {
	bad := func(format string, args ...any) error { return fail(http.StatusUnprocessableEntity, format, args...) }
	files := parseFiles(config)
	for _, f := range files {
		if f.Error != "" {
			return nil, bad("%s cannot be parsed: %s", f.Name, f.Error)
		}
	}
	file, source, ok := findComponent(files, id)
	kind, known := rawKinds[source.Name]
	if !ok || !known {
		return nil, fail(http.StatusNotFound, "no such source")
	}
	s := &rawScheme{source: source, kind: kind, sourceFile: file.Name,
		newFile: "raw." + kind.short + "." + source.Label + ".alloy"}
	rules, probe, strip, unmark := rawNames(kind, source.Label)
	for _, other := range []string{"loki.relabel." + rules, "loki.process." + probe, "loki.relabel." + strip, "loki.process." + unmark} {
		if _, _, taken := findComponent(files, other); taken {
			return nil, bad("%s already exists: the raw fields of this source are added already", other)
		}
	}
	if _, taken := config[s.newFile]; taken {
		return nil, bad("%s already exists", s.newFile)
	}
	forward, ok := argOf(source.Args, "forward_to")
	if !ok || strings.Join(strings.Fields(forward.Raw), "") == "[]" {
		return nil, bad("%s is not connected", id)
	}
	if strings.Contains(source.Raw, rawPrefix) || strings.Contains(source.Raw, rawMarker) {
		return nil, bad("%s uses names with %s, which the scheme removes", id, rawPrefix)
	}

	edits := map[string][]edit{file.Name: {{forward.Start, forward.End,
		"[loki.process." + probe + ".receiver, loki.relabel." + strip + ".receiver]"}}}
	current, hasRules := argOf(source.Args, "relabel_rules")
	if hasRules {
		rulesFile, c, err := rulesOf(files, source, current.Raw)
		if err != nil {
			return nil, err
		}
		if strings.Contains(c.Raw, rawPrefix) || strings.Contains(c.Raw, rawMarker) {
			return nil, bad("%s uses names with %s, which the scheme removes", c.ID, rawPrefix)
		}
		data := config[rulesFile.Name]
		at, alone := ownLine(data, c.End-1)
		if kind.first && len(c.Rules) > 0 {
			at, alone = ownLine(data, c.Rules[0].Start)
			at = min(at, c.Rules[0].CommentStart)
		}
		if !alone {
			return nil, bad("the rules of %s are not on lines of their own", c.ID)
		}
		edits[rulesFile.Name] = append(edits[rulesFile.Name], edit{at, at, addedRule(kind, eolOf(data))})
		for _, r := range c.Rules {
			if action, _ := argOf(r.Args, "action"); !kind.first && (action.Raw == `"labelkeep"` || action.Raw == `"labeldrop"`) {
				s.notes = append(s.notes, c.ID+" has labelkeep or labeldrop: some raw fields may be missing")
				break
			}
		}
	} else {
		data := config[file.Name]
		at, alone := ownLine(data, forward.NameStart)
		if !alone {
			return nil, bad("forward_to of %s is not on a line of its own", id)
		}
		edits[file.Name] = append(edits[file.Name], edit{at, at,
			string(data[at:forward.NameStart]) + "relabel_rules = loki.relabel." + rules + ".rules" + eolOf(data)})
	}
	s.changed = map[string][]byte{s.newFile: []byte(rawFile(kind, id, source.Label, forward.Raw, !hasRules))}
	for name, list := range edits {
		s.changed[name] = applyEdits(config[name], list)
	}
	return s, nil
}

// removeRaw takes the change back: the changed files as they were before buildRaw. The new file is then deleted as a whole.
func removeRaw(config map[string][]byte, id string) (map[string][]byte, error) {
	bad := fail(http.StatusUnprocessableEntity, "the raw fields wiring of %s was changed by hand and cannot be removed", id)
	files := parseFiles(config)
	file, source, ok := findComponent(files, id)
	kind, known := rawKinds[source.Name]
	if !ok || !known {
		return nil, fail(http.StatusNotFound, "no such source")
	}
	rules, _, strip, unmark := rawNames(kind, source.Label)
	last := "loki.relabel." + strip
	if kind.marker {
		last = "loki.process." + unmark
	}
	_, end, ok := findComponent(files, last)
	receivers, has := argOf(end.Args, "forward_to")
	forward, hasForward := argOf(source.Args, "forward_to")
	current, hasRules := argOf(source.Args, "relabel_rules")
	if !ok || !has || !hasForward || !hasRules {
		return nil, bad
	}
	edits := map[string][]edit{file.Name: {{forward.Start, forward.End, receivers.Raw}}}
	if current.Raw == "loki.relabel."+rules+".rules" {
		data := config[file.Name]
		at, _ := ownLine(data, current.NameStart)
		next := bytes.IndexByte(data[current.End:], '\n')
		if next < 0 {
			return nil, bad
		}
		edits[file.Name] = append(edits[file.Name], edit{at, current.End + next + 1, ""})
	} else {
		rulesFile, c, err := rulesOf(files, source, current.Raw)
		if err != nil {
			return nil, err
		}
		added := addedRule(kind, eolOf(config[rulesFile.Name]))
		at := strings.Index(c.Raw, added)
		if at < 0 {
			return nil, bad
		}
		edits[rulesFile.Name] = append(edits[rulesFile.Name], edit{c.Start + at, c.Start + at + len(added), ""})
	}
	restored := map[string][]byte{}
	for name, list := range edits {
		restored[name] = applyEdits(config[name], list)
	}
	return restored, nil
}
