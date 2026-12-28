package main

// Reusable blocks (ARCHITECTURE.md): `stage.use "<id>" {}` in the files of the config folder stands for the stages of
// blocks/<id>.stages. expand makes the files Alloy runs. Only byte ranges are replaced: comments and formatting stay.

import (
	"bytes"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"github.com/grafana/alloy/syntax/ast"
	"github.com/grafana/alloy/syntax/parser"
	"github.com/grafana/alloy/syntax/scanner"
	"github.com/grafana/alloy/syntax/token"
)

const (
	blocksDir = "blocks"
	blockExt  = ".stages"
	useStage  = "stage.use"
	slotStage = "stage.slot"
)

var (
	blockID         = regexp.MustCompile(`^[a-z][a-z0-9_]{0,62}$`)
	headerLine      = regexp.MustCompile(`^\s*//\s*(title|param):\s*(.*?)\s*$`)
	paramName       = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]*$`)
	placeholder     = regexp.MustCompile(`\$\{([A-Za-z_][A-Za-z0-9_]*)\}`)
	ifComment       = regexp.MustCompile(`(?m)^\s*if:\s*(\S+)\s*$`)
	leadingSpace    = regexp.MustCompile(`^[ \t]*`)
	leadingNewlines = regexp.MustCompile(`^(?:[ \t]*\r?\n)+`)
)

// Source is a line of a file of the config folder: `a.alloy` or `blocks/<id>.stages`.
type Source struct {
	File string `json:"file"`
	Line int    `json:"line"`
}

// Origin maps one stage of an expanded file to where it was written.
type Origin struct {
	// Line and EndLine are the lines of the stage in the expanded file.
	Line    int    `json:"line"`
	EndLine int    `json:"endLine"`
	From    Source `json:"from"`
	// Use is the stage.use the stage comes from, nil for a stage written in the file itself.
	Use *Source `json:"use,omitempty"`
}

// Expansion is what Alloy runs.
type Expansion struct {
	Files map[string][]byte
	// Stages lists, for every file that has a stage.use, all its stages in the order of the text.
	Stages map[string][]Origin
	// places are the replaced stage.use of every file, in the order of the text.
	places map[string][]usePlace
}

// usePlace is the lines of a stage.use in its file and of its text in the expanded one.
type usePlace struct {
	line, endLine, outLine, outEndLine int
}

// readBlocks returns the definitions of the config folder by file name. Other files in blocks/ are not definitions.
// A symlink is not followed: a definition which is one is nil and cannot be used, a blocks folder which is one is an error.
func readBlocks(dir string) (map[string][]byte, error) {
	blocks := map[string][]byte{}
	if info, err := os.Lstat(filepath.Join(dir, blocksDir)); err == nil && info.Mode()&fs.ModeSymlink != 0 {
		return nil, fmt.Errorf("%s is a symlink", blocksDir)
	}
	entries, err := os.ReadDir(filepath.Join(dir, blocksDir))
	if errors.Is(err, fs.ErrNotExist) {
		return blocks, nil
	}
	if err != nil {
		return nil, err
	}
	for _, e := range entries {
		id, ok := strings.CutSuffix(e.Name(), blockExt)
		if !ok || e.IsDir() || !blockID.MatchString(id) {
			continue
		}
		if e.Type()&fs.ModeSymlink != 0 {
			blocks[e.Name()] = nil
			continue
		}
		data, err := os.ReadFile(filepath.Join(dir, blocksDir, e.Name()))
		if err != nil {
			return nil, err
		}
		blocks[e.Name()] = data
	}
	return blocks, nil
}

// expand replaces every stage.use of files; a file without one is returned as it is. A definition that no place uses is
// not looked at.
func expand(files, blocks map[string][]byte) (*Expansion, error) {
	x := &expander{blocks: blocks, parsed: map[string]*definition{}}
	out := &Expansion{Files: map[string][]byte{}, Stages: map[string][]Origin{}, places: map[string][]usePlace{}}
	names := make([]string, 0, len(files))
	for name := range files {
		names = append(names, name)
	}
	sort.Strings(names)
	for _, name := range names {
		data := files[name]
		out.Files[name] = data
		if !bytes.Contains(data, []byte(useStage)) {
			continue
		}
		text, origins, places, err := x.file(name, data)
		if err != nil {
			return nil, err
		}
		if len(places) == 0 {
			continue
		}
		if err := locate(name, text, origins); err != nil {
			return nil, err
		}
		out.Files[name], out.Stages[name], out.places[name] = text, origins, places
	}
	return out, nil
}

// locate fills Line and EndLine from the expanded text, and so also proves that it parses.
func locate(name string, text []byte, origins []Origin) error {
	tree, err := parser.ParseFile(name, text)
	if err != nil {
		return fmt.Errorf("%s: the expansion cannot be parsed, check the values of its stage.use: %w", name, err)
	}
	n := 0
	var walk func(ast.Body, bool)
	walk = func(body ast.Body, inStages bool) {
		for _, stmt := range body {
			b, ok := stmt.(*ast.BlockStmt)
			if !ok {
				continue
			}
			full := blockName(b)
			if inStages && isStage(b) {
				if n < len(origins) {
					origins[n].Line = ast.StartPos(b).Position().Line
					origins[n].EndLine = ast.EndPos(b).Position().Line
				}
				n++
				walk(b.Body, full == "stage.match")
				continue
			}
			walk(b.Body, full == "loki.process")
		}
	}
	walk(tree.Body, false)
	if n != len(origins) {
		return fmt.Errorf("%s: the expansion has %d stages, expected %d", name, n, len(origins))
	}
	return nil
}

func blockName(b *ast.BlockStmt) string { return strings.Join(b.Name, ".") }

func isStage(b *ast.BlockStmt) bool { return len(b.Name) == 2 && b.Name[0] == "stage" }

func lineOf(n ast.Node) int { return ast.StartPos(n).Position().Line }

func failAt(file string, line int, format string, args ...any) error {
	return fmt.Errorf("%s:%d: %s", file, line, fmt.Sprintf(format, args...))
}

type expander struct {
	blocks map[string][]byte
	parsed map[string]*definition
}

// edit replaces data[start:end] with text.
type edit struct {
	start, end int
	text       string
	// line and endLine are those of a replaced stage.use.
	line, endLine int
}

// file expands one config file.
func (x *expander) file(name string, data []byte) (out []byte, origins []Origin, places []usePlace, err error) {
	tree, err := parser.ParseFile(name, data)
	if err != nil {
		return nil, nil, nil, fmt.Errorf("cannot expand: %w", err)
	}
	src := newSource(data, tree)
	var edits []edit
	var walk func(ast.Body, bool) error
	walk = func(body ast.Body, inStages bool) error {
		for _, stmt := range body {
			b, ok := stmt.(*ast.BlockStmt)
			if !ok {
				continue
			}
			full := blockName(b)
			switch {
			case full == useStage:
				if !inStages {
					return failAt(name, lineOf(b), "stage.use belongs in a loki.process or a stage.match")
				}
				text, from, err := x.use(name, src, b)
				if err != nil {
					return err
				}
				start, end := span(b)
				edits = append(edits, edit{start, end, text, lineOf(b), ast.EndPos(b).Position().Line})
				origins = append(origins, from...)
			case inStages && isStage(b):
				origins = append(origins, Origin{From: Source{name, lineOf(b)}})
				if err := walk(b.Body, full == "stage.match"); err != nil {
					return err
				}
			default:
				if err := walk(b.Body, full == "loki.process"); err != nil {
					return err
				}
			}
		}
		return nil
	}
	if err := walk(tree.Body, false); err != nil {
		return nil, nil, nil, err
	}
	at, line := 0, 1
	for _, e := range edits {
		out = append(out, data[at:e.start]...)
		line += bytes.Count(data[at:e.start], []byte("\n"))
		end := line + strings.Count(e.text, "\n")
		places = append(places, usePlace{e.line, e.endLine, line, end})
		out = append(out, e.text...)
		at, line = e.end, end
	}
	return append(out, data[at:]...), origins, places, nil
}

// value is a literal given in a place.
type value struct {
	raw  string // as written
	text string // what goes inside a longer string
	off  bool   // "" or false: the `// if:` stages of the parameter do not exist
}

func literal(src *source, e ast.Expr) (value, bool) {
	start, end := span(e)
	v := value{raw: src.text(start, end)}
	sign := ""
	if u, ok := e.(*ast.UnaryExpr); ok && u.Kind == token.SUB {
		sign, e = "-", u.Value
	}
	l, ok := e.(*ast.LiteralExpr)
	if !ok {
		return v, false
	}
	switch l.Kind {
	case token.NUMBER, token.FLOAT:
		v.text = sign + l.Value
	case token.BOOL:
		v.text, v.off = l.Value, l.Value == "false"
		return v, sign == ""
	case token.STRING:
		s, err := strconv.Unquote(l.Value)
		v.text, v.off = s, s == ""
		return v, err == nil && sign == ""
	default:
		return v, false
	}
	return v, true
}

type slotContent struct {
	block   *ast.BlockStmt
	origins []Origin
}

// use returns the text that stands for one stage.use.
func (x *expander) use(file string, src *source, b *ast.BlockStmt) (string, []Origin, error) {
	line := lineOf(b)
	def, err := x.definition(b.Label)
	if err != nil {
		if errors.Is(err, errNoBlock) {
			return "", nil, failAt(file, line, "unknown block %q: there is no %s/%s%s", b.Label, blocksDir, b.Label, blockExt)
		}
		return "", nil, fmt.Errorf("%w (used in %s:%d)", err, file, line)
	}
	values := map[string]value{}
	slots := map[string]slotContent{}
	at := Source{file, line}
	for _, stmt := range b.Body {
		switch s := stmt.(type) {
		case *ast.AttributeStmt:
			name := s.Name.Name
			if _, ok := def.params[name]; !ok {
				return "", nil, failAt(file, lineOf(s), "block %q has no parameter %q", def.id, name)
			}
			if _, ok := values[name]; ok {
				return "", nil, failAt(file, lineOf(s), "parameter %q is given twice", name)
			}
			v, ok := literal(src, s.Value)
			if !ok {
				return "", nil, failAt(file, lineOf(s), "parameter %q must be a string, a number or a bool written here", name)
			}
			values[name] = v
		case *ast.BlockStmt:
			if blockName(s) != "slot" || s.Label == "" {
				return "", nil, failAt(file, lineOf(s), `stage.use takes parameters and slot "<name>" {} only`)
			}
			if !def.slots[s.Label] {
				return "", nil, failAt(file, lineOf(s), "block %q has no slot %q", def.id, s.Label)
			}
			if _, ok := slots[s.Label]; ok {
				return "", nil, failAt(file, lineOf(s), "slot %q is given twice", s.Label)
			}
			origins, err := ownStages(file, s.Body, at)
			if err != nil {
				return "", nil, err
			}
			slots[s.Label] = slotContent{s, origins}
		}
	}
	for _, name := range def.required {
		if _, ok := values[name]; !ok {
			return "", nil, failAt(file, line, "block %q needs the parameter %q", def.id, name)
		}
	}
	indent := indentAt(src, ast.StartPos(b).Position().Offset)
	return def.render(src, indent, values, slots, at)
}

// ownStages checks the content of a slot and lists where its stages are from.
func ownStages(file string, body ast.Body, use Source) ([]Origin, error) {
	var out []Origin
	for _, stmt := range body {
		b, ok := stmt.(*ast.BlockStmt)
		if !ok || !isStage(b) {
			return nil, failAt(file, lineOf(stmt), "a slot holds stages only")
		}
		switch blockName(b) {
		case useStage, slotStage:
			return nil, failAt(file, lineOf(b), "%s is not allowed in a slot", blockName(b))
		case "stage.match":
			from := Source{file, lineOf(b)}
			var stages ast.Body
			for _, s := range b.Body {
				if inner, ok := s.(*ast.BlockStmt); ok && isStage(inner) {
					stages = append(stages, inner)
				}
			}
			nested, err := ownStages(file, stages, use)
			if err != nil {
				return nil, err
			}
			out = append(append(out, Origin{From: from, Use: &use}), nested...)
		default:
			out = append(out, Origin{From: Source{file, lineOf(b)}, Use: &use})
		}
	}
	return out, nil
}

type definition struct {
	id, file string
	src      *source
	title    string
	params   map[string]string // name -> label
	order    []string          // the names as declared
	required []string          // sorted
	switches map[string]bool   // used in `// if:` only
	slots    map[string]bool
	stages   []*defStage
	strings  []stringToken
	// header is where the text that is copied to a place begins, tail where it ends.
	header, tail int
}

type defStage struct {
	block    *ast.BlockStmt
	ifs      []string
	children []*defStage
}

type stringToken struct {
	start, end int
	selector   bool // the selector of a stage.match: LogQL
}

var errNoBlock = errors.New("no such block")

func (x *expander) definition(id string) (*definition, error) {
	if d, ok := x.parsed[id]; ok {
		return d, nil
	}
	data, ok := x.blocks[id+blockExt]
	if !ok || !blockID.MatchString(id) {
		return nil, errNoBlock
	}
	if data == nil {
		return nil, fmt.Errorf("%s/%s%s is a symlink", blocksDir, id, blockExt)
	}
	d, err := parseDefinition(id, data)
	if err != nil {
		return nil, err
	}
	x.parsed[id] = d
	return d, nil
}

func parseDefinition(id string, data []byte) (*definition, error) {
	file := blocksDir + "/" + id + blockExt
	tree, err := parser.ParseFile(file, data)
	if err != nil {
		return nil, fmt.Errorf("cannot expand: %w", err)
	}
	d := &definition{id: id, file: file, src: newSource(data, tree), params: map[string]string{}, slots: map[string]bool{},
		tail: len(bytes.TrimRight(data, " \t\r\n"))}

	first := len(data)
	if len(tree.Body) > 0 {
		first = ast.StartPos(tree.Body[0]).Position().Offset
	}
	for at, n := 0, 1; at < first; n++ {
		next := len(data)
		if i := bytes.IndexByte(data[at:], '\n'); i >= 0 {
			next = at + i + 1
		}
		if m := headerLine.FindStringSubmatch(strings.TrimRight(string(data[at:next]), "\r\n")); m != nil {
			d.header = next
			if m[1] == "param" {
				name, label, _ := strings.Cut(m[2], " ")
				if !paramName.MatchString(name) {
					return nil, failAt(file, n, "%q is not a parameter name", name)
				}
				if _, ok := d.params[name]; ok {
					return nil, failAt(file, n, "parameter %q is declared twice", name)
				}
				d.params[name] = strings.TrimSpace(label)
				d.order = append(d.order, name)
			} else {
				d.title = m[2]
			}
		}
		at = next
	}
	if skip := leadingNewlines.Find(data[d.header:]); skip != nil {
		d.header += len(skip)
	}
	d.tail = max(d.tail, d.header)

	selectors := map[int]bool{}
	var walk func(ast.Body, bool) ([]*defStage, error)
	walk = func(body ast.Body, top bool) ([]*defStage, error) {
		var out []*defStage
		for _, stmt := range body {
			b, ok := stmt.(*ast.BlockStmt)
			if !ok || !isStage(b) {
				if top {
					return nil, failAt(file, lineOf(stmt), "a definition holds stages only")
				}
				continue
			}
			s := &defStage{block: b}
			comment, _ := d.src.commentAbove(lineOf(b), ast.StartPos(b).Position().Offset)
			for _, m := range ifComment.FindAllStringSubmatch(comment, -1) {
				if _, ok := d.params[m[1]]; !ok {
					return nil, failAt(file, lineOf(b), "// if: names %q, which is not a declared parameter", m[1])
				}
				s.ifs = append(s.ifs, m[1])
			}
			switch blockName(b) {
			case useStage:
				return nil, failAt(file, lineOf(b), "a definition cannot use a block")
			case slotStage:
				if b.Label == "" || len(b.Body) > 0 {
					return nil, failAt(file, lineOf(b), `a slot is written stage.slot "<name>" {}`)
				}
				if d.slots[b.Label] {
					return nil, failAt(file, lineOf(b), "slot %q is there twice", b.Label)
				}
				d.slots[b.Label] = true
			case "stage.match":
				if a := attribute(b.Body, "selector"); a != nil {
					selectors[ast.StartPos(a.Value).Position().Offset] = true
				}
			}
			var err error
			if s.children, err = walk(b.Body, false); err != nil {
				return nil, err
			}
			out = append(out, s)
		}
		return out, nil
	}
	if d.stages, err = walk(tree.Body, true); err != nil {
		return nil, err
	}

	for _, t := range stringTokens(data) {
		t.selector = selectors[t.start]
		d.strings = append(d.strings, t)
	}
	return d, d.findRequired()
}

// findRequired: a parameter is optional when every stage holding it has its `// if:`, on itself or around it.
func (d *definition) findRequired() error {
	required, used, placed := map[string]bool{}, map[string]bool{}, map[string]bool{}
	var walk func([]*defStage, map[string]bool)
	walk = func(stages []*defStage, outer map[string]bool) {
		for _, s := range stages {
			guarded := map[string]bool{}
			for name := range outer {
				guarded[name] = true
			}
			for _, name := range s.ifs {
				guarded[name], used[name] = true, true
			}
			start, end := span(s.block)
			for _, t := range d.strings {
				if t.start < start || t.end > end {
					continue
				}
				for _, m := range placeholder.FindAllStringSubmatch(d.src.text(t.start, t.end), -1) {
					if _, ok := d.params[m[1]]; ok {
						used[m[1]], placed[m[1]] = true, true
						// The strings of the nested stages are looked at again with their own conditions.
						if !guarded[m[1]] && !inside(s.children, t) {
							required[m[1]] = true
						}
					}
				}
			}
			walk(s.children, guarded)
		}
	}
	walk(d.stages, nil)
	d.switches = map[string]bool{}
	for name := range d.params {
		d.switches[name] = !placed[name]
		if !used[name] {
			return fmt.Errorf("%s: parameter %q is declared but not used", d.file, name)
		}
		if required[name] {
			d.required = append(d.required, name)
		}
	}
	sort.Strings(d.required)
	return nil
}

func inside(stages []*defStage, t stringToken) bool {
	for _, s := range stages {
		if start, end := span(s.block); t.start >= start && t.end <= end {
			return true
		}
	}
	return false
}

// stringTokens lists the string literals of a text that parses.
func stringTokens(data []byte) []stringToken {
	file := token.NewFile("")
	s := scanner.New(file, data, nil, 0)
	var out []stringToken
	for {
		pos, tok, lit := s.Scan()
		switch tok {
		case token.EOF:
			return out
		case token.STRING:
			start := pos.Position().Offset
			end := start + len(lit)
			if data[start] == '`' {
				// lit has no carriage returns.
				end = start + 2 + bytes.IndexByte(data[start+1:], '`')
			}
			out = append(out, stringToken{start: start, end: end})
		}
	}
}

// render writes the definition for one place; every line after the first gets the indentation of the place.
func (d *definition) render(place *source, indent string, values map[string]value, slots map[string]slotContent, use Source) (string, []Origin, error) {
	var edits []edit
	var origins []Origin
	var walk func([]*defStage)
	walk = func(stages []*defStage) {
		for _, s := range stages {
			start, end := span(s.block)
			on := true
			for _, name := range s.ifs {
				v, given := values[name]
				on = on && given && !v.off
			}
			filled, isFilled := slots[s.block.Label]
			isSlot := blockName(s.block) == slotStage
			if !on || isSlot && (!isFilled || len(filled.block.Body) == 0) {
				edits = append(edits, d.removal(s.block))
				continue
			}
			if isSlot {
				edits = append(edits, edit{start: start, end: end, text: slotText(place, filled.block, indent+indentAt(d.src, start))})
				origins = append(origins, filled.origins...)
				continue
			}
			origins = append(origins, Origin{From: Source{d.file, lineOf(s.block)}, Use: &use})
			walk(s.children)
		}
	}
	walk(d.stages)

	removed := len(edits)
	for _, t := range d.strings {
		dropped := false
		for _, e := range edits[:removed] {
			dropped = dropped || t.start >= e.start && t.end <= e.end
		}
		if dropped {
			continue
		}
		raw := d.src.text(t.start, t.end)
		text, changed, err := d.substitute(raw, t.selector, values)
		if err != nil {
			line := 1 + bytes.Count(d.src.data[:t.start], []byte("\n"))
			return "", nil, failAt(d.file, line, "%v (used in %s:%d)", err, use.File, use.Line)
		}
		if changed {
			edits = append(edits, edit{start: t.start, end: t.end, text: text})
		}
	}
	sort.Slice(edits, func(i, j int) bool { return edits[i].start < edits[j].start })
	return reindent(d.src.data, d.header, d.tail, indent, false, d.strings, edits), origins, nil
}

// removal takes a stage out together with its comment and, when nothing else is there, its lines.
func (d *definition) removal(b *ast.BlockStmt) edit {
	start, end := span(b)
	data := d.src.data
	if len(bytes.TrimSpace(data[d.src.lineStart(start):start])) == 0 {
		_, from := d.src.commentAbove(lineOf(b), start)
		start = max(from, d.header)
		rest := len(data) - end
		if i := bytes.IndexByte(data[end:], '\n'); i >= 0 {
			rest = i + 1
		}
		if len(bytes.TrimSpace(data[end:end+rest])) == 0 {
			end += rest
		}
	}
	return edit{start: start, end: min(end, d.tail)}
}

// substitute fills the parameters into one string literal of a definition.
func (d *definition) substitute(raw string, selector bool, values map[string]value) (string, bool, error) {
	var found [][]int
	for _, m := range placeholder.FindAllStringSubmatchIndex(raw, -1) {
		if _, ok := d.params[raw[m[2]:m[3]]]; ok {
			found = append(found, m)
		}
	}
	if len(found) == 0 {
		return raw, false, nil
	}
	backtick := raw[0] == '`'
	decode := func(s string) (string, error) {
		if backtick {
			return strings.ReplaceAll(s, "\r", ""), nil
		}
		return strconv.Unquote(`"` + s + `"`)
	}
	whole, err := decode(raw[1 : len(raw)-1])
	if err != nil {
		return "", false, err
	}
	if m := placeholder.FindStringSubmatch(whole); m != nil && m[0] == whole {
		if v, ok := values[m[1]]; ok {
			return v.raw, true, nil
		}
		// An optional parameter that is not given cannot get here: its stages are gone.
		return "", false, fmt.Errorf("parameter %q has no value", m[1])
	}
	inserted := make([]string, len(found))
	requote := false
	for i, m := range found {
		name := raw[m[2]:m[3]]
		v, ok := values[name]
		if !ok {
			return "", false, fmt.Errorf("parameter %q has no value", name)
		}
		s := v.text
		if selector {
			before, err := decode(raw[1:m[0]])
			if err != nil {
				return "", false, err
			}
			switch logqlQuote(before) {
			case '"':
				s = escaped(s)
			case '`':
				if strings.Contains(s, "`") {
					return "", false, fmt.Errorf("parameter %q has a backtick and stands in a LogQL backtick string", name)
				}
			}
		}
		inserted[i] = s
		requote = requote || backtick && strings.ContainsAny(s, "`\r")
	}
	var out strings.Builder
	at := 0
	for i, m := range found {
		out.WriteString(raw[at:m[0]])
		s := inserted[i]
		if !backtick {
			s = escaped(s)
		}
		out.WriteString(s)
		at = m[1]
	}
	out.WriteString(raw[at:])
	if !requote {
		return out.String(), true, nil
	}
	// The value cannot stand in a raw string: the literal becomes a quoted one.
	text := placeholder.ReplaceAllStringFunc(whole, func(p string) string {
		for i, m := range found {
			if raw[m[0]:m[1]] == p {
				return inserted[i]
			}
		}
		return p
	})
	return strconv.Quote(text), true, nil
}

// escaped is s as it stands between double quotes, in Alloy and in LogQL.
func escaped(s string) string {
	q := strconv.Quote(s)
	return q[1 : len(q)-1]
}

// logqlQuote tells which LogQL string is open at the end of s, 0 for none.
func logqlQuote(s string) byte {
	var open byte
	for i := 0; i < len(s); i++ {
		switch c := s[i]; {
		case open == 0 && (c == '"' || c == '`'):
			open = c
		case open == '"' && c == '\\':
			i++
		case c == open:
			open = 0
		}
	}
	return open
}

func indentAt(src *source, offset int) string {
	return string(leadingSpace.Find(src.data[src.lineStart(offset):]))
}

// slotText is the content of a slot of a place, moved to the given indentation.
func slotText(place *source, b *ast.BlockStmt, indent string) string {
	start, end := b.LCurlyPos.Position().Offset+1, b.RCurlyPos.Position().Offset
	content := place.data[start:end]
	start += len(content) - len(bytes.TrimLeft(content, " \t\r\n"))
	end -= len(content) - len(bytes.TrimRight(content, " \t\r\n"))
	return reindent(place.data, start, end, indent, true, stringTokens(place.data), nil)
}

// reindent returns data[from:to] with the edits (sorted) applied. Each new line loses the indentation of the first one
// (strip) and gets indent. Lines inside a string are not touched.
func reindent(data []byte, from, to int, indent string, strip bool, literals []stringToken, edits []edit) string {
	old := ""
	if strip {
		old = string(leadingSpace.Find(data[bytes.LastIndexByte(data[:from], '\n')+1:]))
	}
	var out strings.Builder
	lineStart := false
	literal := 0
	for at := from; at < to; {
		if len(edits) > 0 && at == edits[0].start {
			e := edits[0]
			edits = edits[1:]
			if e.text != "" {
				if lineStart {
					out.WriteString(indent)
					lineStart = false
				}
				out.WriteString(e.text)
			}
			at = e.end
			continue
		}
		if lineStart {
			if bytes.HasPrefix(data[at:to], []byte(old)) && old != "" {
				at += len(old)
				lineStart = false
				if at < to && data[at] != '\n' && data[at] != '\r' {
					out.WriteString(indent)
				}
				continue
			}
			if data[at] != '\n' && data[at] != '\r' {
				out.WriteString(indent)
			}
			lineStart = false
		}
		c := data[at]
		out.WriteByte(c)
		if c == '\n' {
			for literal < len(literals) && literals[literal].end <= at {
				literal++
			}
			lineStart = !(literal < len(literals) && literals[literal].start < at)
		}
		at++
	}
	return out.String()
}

// expandFolder is the config folder as Alloy is to run it.
func expandFolder(dir string) (*Expansion, error) {
	files, err := readDir(dir)
	if err != nil {
		return nil, err
	}
	blocks, err := readBlocks(dir)
	if err != nil {
		return nil, err
	}
	return expand(files, blocks)
}

// expandCommand is `alloy-graph expand <config> <out>`: run.sh makes the running copy with it.
func expandCommand(configDir, outDir string) error {
	x, err := expandFolder(configDir)
	if err != nil {
		return err
	}
	for name, data := range x.Files {
		if err := os.WriteFile(filepath.Join(outDir, name), data, 0o644); err != nil {
			return err
		}
	}
	return nil
}
