package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"slices"
	"sort"
	"strconv"
	"strings"

	"github.com/grafana/alloy/syntax/ast"
	"github.com/grafana/alloy/syntax/parser"
)

const (
	// One component per prefix holds its rules again, so the config grows with the square of their number.
	maxRules  = 100
	maxLabels = 64
)

// The namespaces of the standard library. Any other name in a rule is a reference to a component.
var stdlib = []string{"array", "constants", "convert", "encoding", "file", "string", "sys"}

type outsideRefs struct{ found *string }

func (v outsideRefs) Visit(node ast.Node) ast.Visitor {
	switch n := node.(type) {
	case *ast.CallExpr:
		// A function called by its plain name, such as env(...), is part of the language.
		if _, plain := n.Value.(*ast.IdentifierExpr); plain {
			for _, arg := range n.Args {
				ast.Walk(v, arg)
			}
			return nil
		}
	case *ast.AccessExpr:
		if path := accessPath(n); path != nil {
			if !slices.Contains(stdlib, path[0]) {
				*v.found = strings.Join(path, ".")
			}
			return nil
		}
	case *ast.IdentifierExpr:
		*v.found = n.Ident.Name
	}
	return v
}

// ruleBlocks returns the text of every `rule` block of the one relabel component that src must be.
func ruleBlocks(src string) ([]string, error) {
	bad := func(format string, args ...any) error { return fail(http.StatusBadRequest, format, args...) }
	tree, err := parser.ParseFile("component.alloy", []byte(src))
	if err != nil {
		return nil, bad("the component cannot be parsed: %v", err)
	}
	var component *ast.BlockStmt
	if len(tree.Body) == 1 {
		component, _ = tree.Body[0].(*ast.BlockStmt)
	}
	if component == nil || !withRules[strings.Join(component.Name, ".")] {
		return nil, bad("one relabel component is needed")
	}
	var out []string
	// The other statements of the component are not used.
	for _, stmt := range component.Body {
		b, ok := stmt.(*ast.BlockStmt)
		if !ok || strings.Join(b.Name, ".") != "rule" {
			continue
		}
		n := len(out) + 1
		if b.Label != "" {
			return nil, bad("rule %d: a rule has no label", n)
		}
		for _, inner := range b.Body {
			if _, ok := inner.(*ast.AttributeStmt); !ok {
				return nil, bad("rule %d: a rule holds no blocks", n)
			}
		}
		var ref string
		ast.Walk(outsideRefs{&ref}, b.Body)
		if ref != "" {
			return nil, bad("rule %d refers to %s: a dry run has no other components", n, ref)
		}
		start, end := span(b)
		out = append(out, src[start:end])
	}
	if len(out) > maxRules {
		return nil, bad("more than %d rules", maxRules)
	}
	return out, nil
}

func targetOf(labels map[string]string) string {
	names := make([]string, 0, len(labels))
	for name := range labels {
		names = append(names, name)
	}
	sort.Strings(names)
	pairs := make([]string, len(names))
	for i, name := range names {
		pairs[i] = strconv.Quote(name) + " = " + strconv.Quote(labels[name])
	}
	return "{" + strings.Join(pairs, ", ") + "}"
}

// rulesConfig has one component per prefix of the rules: Alloy gives no result per rule.
func rulesConfig(rules []string, labels map[string]string) string {
	var b strings.Builder
	for n := 1; n <= len(rules); n++ {
		fmt.Fprintf(&b, "discovery.relabel \"p%d\" {\n  targets = [%s]\n", n, targetOf(labels))
		for _, rule := range rules[:n] {
			b.WriteString(rule + "\n")
		}
		b.WriteString("}\n")
	}
	return b.String()
}

// Step is the result after one rule.
type Step struct {
	Dropped bool              `json:"dropped,omitempty"`
	Labels  map[string]string `json:"labels"`
}

type rulesResult struct {
	Steps []Step `json:"steps"`
	runStats
}

// stepOf reads `exports.output` of the component API of Alloy: a list with the target, or an empty one when it was dropped.
func stepOf(body []byte) (Step, error) {
	var component struct {
		Exports []struct {
			Name  string          `json:"name"`
			Value json.RawMessage `json:"value"`
		} `json:"exports"`
	}
	if err := json.Unmarshal(body, &component); err != nil {
		return Step{}, err
	}
	for _, e := range component.Exports {
		if e.Name != "output" {
			continue
		}
		var output struct {
			Value []struct {
				Value []struct {
					Key   string `json:"key"`
					Value struct {
						Value string `json:"value"`
					} `json:"value"`
				} `json:"value"`
			} `json:"value"`
		}
		if err := json.Unmarshal(e.Value, &output); err != nil {
			return Step{}, err
		}
		if len(output.Value) == 0 {
			return Step{Dropped: true}, nil
		}
		labels := map[string]string{}
		for _, l := range output.Value[0].Value {
			labels[l.Key] = l.Value.Value
		}
		return Step{Labels: labels}, nil
	}
	return Step{}, fmt.Errorf("the component has no output")
}

func (d *dryRunner) rules(ctx context.Context, component string, labels map[string]string) (rulesResult, error) {
	result := rulesResult{Steps: []Step{}}
	rules, err := ruleBlocks(component)
	if err != nil {
		return result, err
	}
	if len(labels) > maxLabels {
		return result, fail(http.StatusBadRequest, "more than %d labels", maxLabels)
	}
	if len(rules) == 0 {
		return result, nil
	}
	result.runStats, err = d.run(ctx, rulesConfig(rules, labels), func(get func(string) ([]byte, error)) error {
		for n := 1; n <= len(rules); n++ {
			body, err := get(fmt.Sprintf("/api/v0/web/components/discovery.relabel.p%d", n))
			if err != nil {
				return err
			}
			step, err := stepOf(body)
			if err != nil {
				return err
			}
			result.Steps = append(result.Steps, step)
		}
		return nil
	})
	return result, err
}

func (d *dryRunner) serveRules(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Component string            `json:"component"`
		Labels    map[string]string `json:"labels"`
	}
	err := readRequest(w, r, &req)
	var result rulesResult
	if err == nil {
		result, err = d.rules(r.Context(), req.Component, req.Labels)
	}
	if err != nil {
		replyError(w, err)
		return
	}
	log.Printf("INFO: dry run of %d rules: %d ms, peak %d MiB", len(result.Steps), result.DurationMs, result.PeakRSS>>20)
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	if err := json.NewEncoder(w).Encode(result); err != nil {
		log.Print("ERROR: ", err)
	}
}
