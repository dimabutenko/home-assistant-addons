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
)

// matchSpan is a start and an end in UTF-16 code units, as the page indexes a string; nil: no match.
type matchSpan []int

type lineMatch struct {
	Match matchSpan `json:"match"`
	// Groups has one span per capturing group of the expression; nil for a group that took no part.
	Groups []matchSpan `json:"groups,omitempty"`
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

func matchLines(expression string, wholeValue bool, lines []string) (matchResult, error) {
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
	for _, line := range lines {
		var found lineMatch
		if at := re.FindStringSubmatchIndex(line); at != nil {
			spans := utf16Spans(line, at)
			found = lineMatch{Match: spans[0], Groups: spans[1:]}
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
	}
	err := readRequestOf(w, r, maxMatchBody, &req)
	var result matchResult
	if err == nil {
		result, err = matchLines(req.Regex, req.WholeValue, req.Lines)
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
