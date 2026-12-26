package main

// Matching of the block editor (task 53): the expression of a form on lines of the page, with the RE2 that Alloy uses.
// Nothing here stores or logs the expression or the lines.

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"regexp"
	"unicode/utf16"
)

const (
	maxMatchBody   = 256 << 10
	maxMatchLines  = 200
	maxMatchGroups = 100
	// All the lines after a replacement; a long new text in many places would grow without end.
	maxReplaced = 1 << 20
)

// matchSpan is a start and an end in UTF-16 code units, as the page indexes a string; nil: no match.
type matchSpan []int

type lineMatch struct {
	Match matchSpan `json:"match"`
	// Groups has one span per capturing group of the expression; nil for a group that took no part.
	Groups []matchSpan `json:"groups,omitempty"`
	// Replaced is set when a replacement was asked for and the line matches.
	Replaced *replacedLine `json:"replaced,omitempty"`
}

// replacedLine is what stage.replace makes of a line.
type replacedLine struct {
	// Spans are the pieces of the line that are replaced, Inserted the new pieces in After.
	Spans    []matchSpan `json:"spans"`
	After    string      `json:"after"`
	Inserted []matchSpan `json:"inserted"`
}

type matchResult struct {
	// Error: the expression does not compile; the rest is empty then.
	Error string `json:"error,omitempty"`
	// Names of the capturing groups in order; empty for a group without a name.
	Names []string    `json:"names"`
	Lines []lineMatch `json:"lines"`
}

// compileExpression compiles as Alloy does: a relabel rule is anchored to the whole value
// (component/common/relabel, v1.23.0). The error names the expression as it was written.
func compileExpression(expression string, wholeValue bool) (*regexp.Regexp, error) {
	re, err := regexp.Compile(expression)
	if err != nil || !wholeValue {
		return re, err
	}
	return regexp.Compile("^(?s:" + expression + ")$")
}

// utf16Spans turns the byte positions of FindStringSubmatchIndex into spans of UTF-16 code units.
func utf16Spans(line string, at []int) []matchSpan {
	units := make([]int, len(line)+1)
	n := 0
	for i, r := range line {
		units[i] = n
		n += utf16.RuneLen(r)
	}
	units[len(line)] = n
	spans := make([]matchSpan, len(at)/2)
	for i := range spans {
		if at[2*i] >= 0 {
			spans[i] = matchSpan{units[at[2*i]], units[at[2*i+1]]}
		}
	}
	return spans
}

func utf16Len(s string) int {
	n := 0
	for _, r := range s {
		n += utf16.RuneLen(r)
	}
	return n
}

// replaceGroups does what stage.replace does (getReplacedEntry in component/loki/process/stages/replace.go, v1.23.0):
// in every match, what each group matches gets the new text, unless an earlier group already covered its start. The new
// text is put in as written: a template is not evaluated. nil: the result is longer than limit bytes.
func replaceGroups(re *regexp.Regexp, line, replacement string, limit int) *replacedLine {
	var after []byte
	var spans, inserted []int
	end, units := 0, 0
	for _, at := range re.FindAllStringSubmatchIndex(line, -1) {
		for i := 2; i < len(at); i += 2 {
			start := at[i]
			if start < 0 || (end != 0 && end > start) {
				continue
			}
			before := line[end:start]
			if len(after)+len(before)+len(replacement) > limit {
				return nil
			}
			after = append(append(after, before...), replacement...)
			units += utf16Len(before)
			inserted = append(inserted, units, units+utf16Len(replacement))
			units += utf16Len(replacement)
			spans = append(spans, start, at[i+1])
			end = at[i+1]
		}
	}
	if len(after)+len(line)-end > limit {
		return nil
	}
	result := &replacedLine{Spans: utf16Spans(line, spans), After: string(append(after, line[end:]...)), Inserted: []matchSpan{}}
	for i := 0; i < len(inserted); i += 2 {
		result.Inserted = append(result.Inserted, matchSpan(inserted[i:i+2]))
	}
	return result
}

// matchLines matches each line; with a replacement it also says what stage.replace makes of it.
func matchLines(expression string, wholeValue bool, lines []string, replacement *string) (matchResult, error) {
	result := matchResult{Names: []string{}, Lines: []lineMatch{}}
	if len(lines) > maxMatchLines {
		return result, fail(http.StatusBadRequest, "at most %d lines", maxMatchLines)
	}
	re, err := compileExpression(expression, wholeValue)
	if err != nil {
		result.Error = err.Error()
		return result, nil
	}
	if re.NumSubexp() > maxMatchGroups {
		return result, fail(http.StatusBadRequest, "at most %d captured pieces", maxMatchGroups)
	}
	result.Names = append(result.Names, re.SubexpNames()[1:]...)
	left := maxReplaced
	for _, line := range lines {
		var found lineMatch
		if at := re.FindStringSubmatchIndex(line); at != nil {
			spans := utf16Spans(line, at)
			found = lineMatch{Match: spans[0], Groups: spans[1:]}
			if replacement != nil {
				found.Replaced = replaceGroups(re, line, *replacement, left)
				if found.Replaced == nil {
					return result, fail(http.StatusBadRequest, "the lines after the replacement are too long")
				}
				left -= len(found.Replaced.After)
			}
		}
		result.Lines = append(result.Lines, found)
	}
	return result, nil
}

func serveMatch(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Regex      string   `json:"regex"`
		WholeValue bool     `json:"wholeValue"`
		Lines      []string `json:"lines"`
		// Replacement, when given (also empty), asks for the lines after stage.replace.
		Replacement *string `json:"replacement"`
	}
	err := readRequestOf(w, r, maxMatchBody, &req)
	var result matchResult
	if err == nil {
		result, err = matchLines(req.Regex, req.WholeValue, req.Lines, req.Replacement)
	}
	if err != nil {
		status := http.StatusInternalServerError
		var se *saveError
		if errors.As(err, &se) {
			status = se.status
		}
		reply(w, status, map[string]string{"error": err.Error()})
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	if err := json.NewEncoder(w).Encode(result); err != nil {
		log.Print("ERROR: cannot send the matches: ", err)
	}
}
