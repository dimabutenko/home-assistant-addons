package main

import (
	"bytes"
	"slices"
	"sort"
	"strings"

	"github.com/grafana/alloy/syntax/ast"
	"github.com/grafana/alloy/syntax/parser"
)

// All offsets are byte offsets into the file, End is exclusive: src[Start:End] is exactly the text of the element. Editing (a later
// stage) replaces such ranges only, so everything else in the file stays byte-identical.

// Arg is an attribute (Raw = the expression text) or an inner block (Args = its content).
type Arg struct {
	Name  string `json:"name"`
	Raw   string `json:"raw"`
	Start int    `json:"start"`
	End   int    `json:"end"`
	// NameStart is where the whole statement begins: an attribute is removed together with its name.
	NameStart int   `json:"nameStart"`
	Args      []Arg `json:"args,omitempty"`
}

// Node is what every block has: components, stages and rules.
type Node struct {
	Comment string `json:"comment"`
	// CommentStart is the start of the line of the first comment line above, or of the element's own line without a comment.
	CommentStart int    `json:"commentStart"`
	Line         int    `json:"line"`
	Start        int    `json:"start"`
	End          int    `json:"end"`
	Raw          string `json:"raw"`
	// Args are the attributes and inner blocks, without the nested stages and rules.
	Args []Arg `json:"args"`
}

// Stage is one `stage.<type>` block of loki.process; Stages holds the nested chain of stage.match.
type Stage struct {
	Node
	Type   string  `json:"type"`
	Stages []Stage `json:"stages"`
	// Label is the block of a stage.use and the name of a stage.slot.
	Label string `json:"label,omitempty"`
	// Slots are the own stages of a stage.use; its Args are the values of the parameters only.
	Slots []Slot `json:"slots,omitempty"`
}

// Slot is one `slot "<name>"` of a stage.use.
type Slot struct {
	Node
	Name   string  `json:"name"`
	Stages []Stage `json:"stages"`
}

// Ref is a reference from one component to an export of another one.
type Ref struct {
	Target string `json:"target"`
	Export string `json:"export"`
	Attr   string `json:"attr"`
}

// Rule is one `rule` block.
type Rule struct {
	Node
}

// The components whose `rule` blocks are listed.
var withRules = map[string]bool{"loki.relabel": true, "discovery.relabel": true, "prometheus.relabel": true}

// Component is a top-level labelled block.
type Component struct {
	Node
	ID     string  `json:"id"`
	Name   string  `json:"name"`
	Label  string  `json:"label"`
	Stages []Stage `json:"stages"`
	Refs   []Ref   `json:"refs"`
	// Rules are the `rule` blocks of the relabel components, in their order.
	Rules []Rule `json:"rules"`
}

// File is the parse result of one *.alloy file.
type File struct {
	Name  string `json:"name"`
	Error string `json:"error,omitempty"`
	// Source and Hash are what an edit starts from: PUT /api/file takes Hash as `base`.
	Source     string      `json:"source"`
	Hash       string      `json:"hash"`
	Components []Component `json:"components"`
}

type source struct {
	data     []byte
	comments map[int]*ast.Comment // by the line of the comment; only comments that are alone on their line
}

// parseFiles parses every file and then resolves the references between the components of all of them.
func parseFiles(files map[string][]byte) []File {
	names := make([]string, 0, len(files))
	for name := range files {
		names = append(names, name)
	}
	sort.Strings(names)

	out := make([]File, 0, len(names))
	bodies := map[string]ast.Body{}
	for _, name := range names {
		f := File{Name: name, Components: []Component{}}
		data := files[name]
		f.Source, f.Hash = string(data), hashOf(data)
		tree, err := parser.ParseFile(name, data)
		if err != nil {
			f.Error = err.Error()
			out = append(out, f)
			continue
		}
		src := newSource(data, tree)
		for _, stmt := range tree.Body {
			block, ok := stmt.(*ast.BlockStmt)
			// Unlabelled top-level blocks (logging, tracing) are settings, not components.
			if !ok || block.Label == "" {
				continue
			}
			c := src.component(block)
			bodies[c.ID] = block.Body
			f.Components = append(f.Components, c)
		}
		out = append(out, f)
	}
	for i := range out {
		for j := range out[i].Components {
			c := &out[i].Components[j]
			c.Refs = findRefs(bodies[c.ID], bodies)
		}
	}
	return out
}

func newSource(data []byte, tree *ast.File) *source {
	s := &source{data: data, comments: map[int]*ast.Comment{}}
	for _, group := range tree.Comments {
		for _, c := range group {
			pos := c.StartPos.Position()
			lineStart := bytes.LastIndexByte(data[:pos.Offset], '\n') + 1
			if len(bytes.TrimSpace(data[lineStart:pos.Offset])) == 0 {
				s.comments[pos.Line] = c
			}
		}
	}
	return s
}

func (s *source) lineStart(offset int) int { return bytes.LastIndexByte(s.data[:offset], '\n') + 1 }

// commentAbove returns the `//` lines directly above the element at offset start (no blank line between) and where they begin.
func (s *source) commentAbove(line, start int) (string, int) {
	from := s.lineStart(start)
	var lines []string
	for l := line - 1; l > 0; l-- {
		c, ok := s.comments[l]
		if !ok || !strings.HasPrefix(c.Text, "//") {
			break
		}
		from = s.lineStart(c.StartPos.Position().Offset)
		text := strings.TrimRight(strings.TrimPrefix(c.Text, "//"), "\r")
		lines = append([]string{strings.TrimPrefix(text, " ")}, lines...)
	}
	return strings.Join(lines, "\n"), from
}

// span returns the byte range of a node.
func span(n ast.Node) (int, int) {
	return ast.StartPos(n).Position().Offset, ast.EndPos(n).Position().Offset + 1
}

func (s *source) text(start, end int) string { return string(s.data[start:end]) }

func (s *source) node(b *ast.BlockStmt) Node {
	start, end := span(b)
	line := ast.StartPos(b).Position().Line
	comment, commentStart := s.commentAbove(line, start)
	return Node{
		Comment: comment, CommentStart: commentStart, Line: line, Start: start, End: end, Raw: s.text(start, end),
		// The rules of a relabel component are listed apart; those of stage.truncate are inner blocks like any other.
		Args: s.args(b.Body, strings.Join(b.Name, ".") != "stage.truncate"),
	}
}

func (s *source) component(b *ast.BlockStmt) Component {
	name := strings.Join(b.Name, ".")
	c := Component{Node: s.node(b), ID: name + "." + b.Label, Name: name, Label: b.Label, Stages: []Stage{}, Refs: []Ref{}, Rules: []Rule{}}
	if name == "loki.process" {
		c.Stages = s.stages(b.Body)
	}
	if withRules[name] {
		c.Rules = s.rules(b.Body)
	}
	return c
}

func (s *source) rules(body ast.Body) []Rule {
	out := []Rule{}
	for _, stmt := range body {
		if b, ok := stmt.(*ast.BlockStmt); ok && strings.Join(b.Name, ".") == "rule" {
			out = append(out, Rule{Node: s.node(b)})
		}
	}
	return out
}

func (s *source) stages(body ast.Body) []Stage {
	out := []Stage{}
	for _, stmt := range body {
		b, ok := stmt.(*ast.BlockStmt)
		if !ok || len(b.Name) != 2 || b.Name[0] != "stage" {
			continue
		}
		stage := Stage{Node: s.node(b), Type: b.Name[1], Stages: s.stages(b.Body), Label: b.Label}
		if blockName(b) == useStage {
			stage.Args = slices.DeleteFunc(stage.Args, func(a Arg) bool { return a.Args != nil })
			for _, inner := range b.Body {
				if slot, ok := inner.(*ast.BlockStmt); ok && blockName(slot) == "slot" {
					stage.Slots = append(stage.Slots, Slot{Node: s.node(slot), Name: slot.Label, Stages: s.stages(slot.Body)})
				}
			}
		}
		out = append(out, stage)
	}
	return out
}

// args lists the attributes and inner blocks of a block, without the nested stages and, with skipRules, the rules.
func (s *source) args(body ast.Body, skipRules bool) []Arg {
	out := []Arg{}
	for _, stmt := range body {
		switch n := stmt.(type) {
		case *ast.AttributeStmt:
			start, end := span(n.Value)
			out = append(out, Arg{Name: n.Name.Name, Raw: s.text(start, end), Start: start, End: end, NameStart: ast.StartPos(n).Position().Offset})
		case *ast.BlockStmt:
			if (len(n.Name) == 2 && n.Name[0] == "stage") || (skipRules && strings.Join(n.Name, ".") == "rule") {
				continue
			}
			start, end := span(n)
			name := strings.Join(n.Name, ".")
			if n.Label != "" {
				name += "." + n.Label
			}
			out = append(out, Arg{Name: name, Raw: s.text(start, end), Start: start, End: end, NameStart: start, Args: s.args(n.Body, skipRules)})
		}
	}
	return out
}

type refVisitor struct {
	known map[string]ast.Body
	attr  string
	refs  *[]Ref
}

func (v refVisitor) Visit(node ast.Node) ast.Visitor {
	switch n := node.(type) {
	case *ast.AttributeStmt:
		v.attr = n.Name.Name
	case *ast.AccessExpr:
		parts := accessPath(n)
		for i := len(parts) - 1; i > 0; i-- {
			id := strings.Join(parts[:i], ".")
			if _, ok := v.known[id]; ok {
				*v.refs = append(*v.refs, Ref{Target: id, Export: strings.Join(parts[i:], "."), Attr: v.attr})
				return nil
			}
		}
	}
	return v
}

// accessPath turns `loki.write.default.receiver` into its parts; nil if the expression is not a plain name chain.
func accessPath(e ast.Expr) []string {
	switch n := e.(type) {
	case *ast.IdentifierExpr:
		return []string{n.Ident.Name}
	case *ast.AccessExpr:
		if head := accessPath(n.Value); head != nil {
			return append(head, n.Name.Name)
		}
	}
	return nil
}

func findRefs(body ast.Body, known map[string]ast.Body) []Ref {
	refs := []Ref{}
	ast.Walk(refVisitor{known: known, refs: &refs}, body)
	return refs
}
