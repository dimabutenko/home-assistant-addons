// The replay of relabel rules for the debugger: what a chain of rule sets does to a label set, rule by rule, as Alloy
// 1.23.0 does it (docs/tasks/70-debug-path.md, "Replay").
//
// relabelStep, labelBuilder and the anchoring of the regular expressions are ported from Prometheus 0.316.0
// (model/relabel/relabel.go, model/labels/labels_common.go), with legacy label names, which is what Alloy gives it:
//
// Copyright The Prometheus Authors
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
// http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.
package main

import (
	"crypto/md5"
	"encoding/binary"
	"errors"
	"fmt"
	"maps"
	"regexp" // Alloy uses grafana/regexp, a faster copy of this package with the same syntax and results.
	"slices"
	"strconv"
	"strings"

	"github.com/grafana/alloy/syntax/ast"
	"github.com/grafana/alloy/syntax/parser"
	"github.com/grafana/alloy/syntax/vm"
)

// relabelRegexp is a regular expression which matches a whole value.
type relabelRegexp struct{ *regexp.Regexp }

// UnmarshalText implements encoding.TextUnmarshaler.
func (re *relabelRegexp) UnmarshalText(text []byte) (err error) {
	re.Regexp, err = regexp.Compile("^(?s:" + string(text) + ")$")
	return err
}

// relabelRule is a `rule` block, decoded.
type relabelRule struct {
	SourceLabels []string      `alloy:"source_labels,attr,optional"`
	Separator    string        `alloy:"separator,attr,optional"`
	Regex        relabelRegexp `alloy:"regex,attr,optional"`
	Modulus      uint64        `alloy:"modulus,attr,optional"`
	TargetLabel  string        `alloy:"target_label,attr,optional"`
	Replacement  string        `alloy:"replacement,attr,optional"`
	Action       string        `alloy:"action,attr,optional"`

	// err: why the rule cannot be replayed. The other fields are not to be used then.
	err error
}

var anyValue = regexp.MustCompile("^(?s:(.*))$")

// SetToDefault implements syntax.Defaulter.
func (r *relabelRule) SetToDefault() {
	*r = relabelRule{Action: "replace", Separator: ";", Regex: relabelRegexp{anyValue}, Replacement: "$1"}
}

// Validate implements syntax.Validator. Alloy has validated the files it runs, so only what the replay relies on is
// checked here.
func (r *relabelRule) Validate() error {
	switch r.Action {
	case "replace", "hashmod", "lowercase", "uppercase", "keepequal", "dropequal":
		if r.TargetLabel == "" {
			return fmt.Errorf("the action %s needs a target_label", r.Action)
		}
		if r.Action == "hashmod" && r.Modulus == 0 {
			return errors.New("the action hashmod needs a modulus")
		}
	case "keep", "drop", "labelmap", "labeldrop", "labelkeep":
	default:
		return fmt.Errorf("unknown action %q", r.Action)
	}
	return nil
}

// decodeRules decodes the rules of a component. A rule which cannot be decoded, for one because it takes a value from
// another component, keeps its place and says why.
func decodeRules(rules []Rule) []relabelRule {
	out := make([]relabelRule, len(rules))
	for i, rule := range rules {
		if err := decodeRule(rule.Raw, &out[i]); err != nil {
			out[i] = relabelRule{err: err}
		}
	}
	return out
}

func decodeRule(text string, into *relabelRule) error {
	file, err := parser.ParseFile("rule", []byte(text))
	if err != nil {
		return err
	}
	if len(file.Body) != 1 {
		return errors.New("not one rule block")
	}
	block, ok := file.Body[0].(*ast.BlockStmt)
	if !ok {
		return errors.New("not a rule block")
	}
	return vm.New(block).Evaluate(nil, into)
}

type label struct{ name, value string }

// labelBuilder holds a label set while rules change it. Its order is the one of Prometheus: the labels it began with,
// by name, then those set since. labelmap depends on it when two labels get the same name.
type labelBuilder struct {
	base, add []label
	del       []string
}

func newLabelBuilder(labels map[string]string) *labelBuilder {
	b := &labelBuilder{}
	for _, name := range slices.Sorted(maps.Keys(labels)) {
		if labels[name] != "" { // an empty label is a missing one
			b.base = append(b.base, label{name, labels[name]})
		}
	}
	return b
}

func named(name string) func(label) bool { return func(l label) bool { return l.name == name } }

func (b *labelBuilder) get(name string) string {
	if i := slices.IndexFunc(b.add, named(name)); i >= 0 {
		return b.add[i].value
	}
	if slices.Contains(b.del, name) {
		return ""
	}
	if i := slices.IndexFunc(b.base, named(name)); i >= 0 {
		return b.base[i].value
	}
	return ""
}

func (b *labelBuilder) set(name, value string) {
	if value == "" {
		b.remove(name)
		return
	}
	if i := slices.IndexFunc(b.add, named(name)); i >= 0 {
		b.add[i].value = value
		return
	}
	b.add = append(b.add, label{name, value})
}

func (b *labelBuilder) remove(name string) {
	b.add = slices.DeleteFunc(b.add, named(name))
	b.del = append(b.del, name)
}

// all is a copy of the labels: a rule may change them while it goes through them.
func (b *labelBuilder) all() []label {
	out := []label{}
	for _, l := range b.base {
		if !slices.Contains(b.del, l.name) && !slices.ContainsFunc(b.add, named(l.name)) {
			out = append(out, l)
		}
	}
	return append(out, b.add...)
}

func (b *labelBuilder) labels() map[string]string {
	out := map[string]string{}
	for _, l := range b.all() {
		out[l.name] = l.value
	}
	return out
}

// legacyName tells whether a label may be written by `replace`.
func legacyName(name string) bool {
	for i, c := range name {
		if !(c == '_' || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9' && i > 0)) {
			return false
		}
	}
	return name != ""
}

// relabelStep applies one rule. false: the rule drops.
func relabelStep(r *relabelRule, b *labelBuilder) bool {
	values := make([]string, 0, len(r.SourceLabels))
	for _, name := range r.SourceLabels {
		values = append(values, b.get(name))
	}
	val := strings.Join(values, r.Separator)

	switch r.Action {
	case "drop":
		return !r.Regex.MatchString(val)
	case "keep":
		return r.Regex.MatchString(val)
	case "dropequal":
		return b.get(r.TargetLabel) != val
	case "keepequal":
		return b.get(r.TargetLabel) == val
	case "replace":
		indexes := r.Regex.FindStringSubmatchIndex(val)
		// If there is no match no replacement must take place.
		if indexes == nil {
			break
		}
		target := string(r.Regex.ExpandString([]byte{}, r.TargetLabel, val, indexes))
		if !legacyName(target) {
			break
		}
		b.set(target, string(r.Regex.ExpandString([]byte{}, r.Replacement, val, indexes)))
	case "lowercase":
		b.set(r.TargetLabel, strings.ToLower(val))
	case "uppercase":
		b.set(r.TargetLabel, strings.ToUpper(val))
	case "hashmod":
		hash := md5.Sum([]byte(val))
		b.set(r.TargetLabel, strconv.FormatUint(binary.BigEndian.Uint64(hash[8:])%r.Modulus, 10))
	case "labelmap":
		for _, l := range b.all() {
			if r.Regex.MatchString(l.name) {
				b.set(r.Regex.ReplaceAllString(l.name, r.Replacement), l.value)
			}
		}
	case "labeldrop":
		for _, l := range b.all() {
			if r.Regex.MatchString(l.name) {
				b.remove(l.name)
			}
		}
	case "labelkeep":
		for _, l := range b.all() {
			if !r.Regex.MatchString(l.name) {
				b.remove(l.name)
			}
		}
	}
	return true
}

// ruleSetKind is the component which runs a set of rules. They differ in what they forward and drop.
type ruleSetKind int

const (
	// The sources forward without the `__` labels. journal drops an entry which has no other ones, api one which has
	// none at all.
	journalRules ruleSetKind = iota
	apiRules
	// syslog ignores the result of the rules: an entry is forwarded with the labels as they are at the rule which
	// stopped.
	syslogRules
	// loki.relabel keeps the `__` labels and drops an entry which has no labels.
	relabelRules
)

// ruleSet is the rules of one component of the chain.
type ruleSet struct {
	component string
	kind      ruleSetKind
	rules     []relabelRule
}

// ruleRef names a rule by its component and its number, from 1.
type ruleRef struct {
	Component string `json:"component"`
	Rule      int    `json:"rule"`
}

// ruleStep is the labels after one rule.
type ruleStep struct {
	ruleRef
	Labels map[string]string `json:"labels"`
	// Dropped: this rule dropped. The syslog source forwards the entry nevertheless.
	Dropped bool `json:"dropped,omitempty"`
}

type replayed struct {
	steps []ruleStep
	// forwarded is what each set passed on, as far as the replay came.
	forwarded []map[string]string
	// dropped is where the entry ended; rule 0: the component had no labels left.
	dropped *ruleRef
	// unknown is the rule from which on nothing can be said, and why.
	unknown *ruleRef
	err     error
}

// replay follows a label set through the sets of a chain, the one of the source first.
func replay(sets []ruleSet, labels map[string]string) replayed {
	out := replayed{steps: []ruleStep{}}
	for _, set := range sets {
		b := newLabelBuilder(labels)
		stopped := 0
		for i := range set.rules {
			ref := ruleRef{set.component, i + 1}
			if err := set.rules[i].err; err != nil {
				out.unknown, out.err = &ref, err
				return out
			}
			keep := relabelStep(&set.rules[i], b)
			out.steps = append(out.steps, ruleStep{ruleRef: ref, Labels: b.labels(), Dropped: !keep})
			if !keep {
				stopped = i + 1
				break
			}
		}
		if stopped > 0 && set.kind != syslogRules {
			out.dropped = &ruleRef{set.component, stopped}
			return out
		}
		labels = b.labels()
		empty := set.kind == apiRules && len(labels) == 0
		if set.kind != relabelRules {
			maps.DeleteFunc(labels, func(name, _ string) bool { return strings.HasPrefix(name, "__") })
		}
		if empty || ((set.kind == journalRules || set.kind == relabelRules) && len(labels) == 0) {
			out.dropped = &ruleRef{set.component, 0}
			return out
		}
		out.forwarded = append(out.forwarded, labels)
	}
	return out
}
