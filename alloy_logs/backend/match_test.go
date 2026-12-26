package main

import (
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
)

func matched(t *testing.T, expression string, wholeValue bool, lines ...string) matchResult {
	t.Helper()
	result, err := matchLines(expression, wholeValue, lines, nil)
	if err != nil {
		t.Fatal(err)
	}
	return result
}

func TestMatchAnchoring(t *testing.T) {
	// A stage expression is found anywhere; a relabel regex is the whole value, with . also a new line.
	if got := matched(t, `a.c`, false, "xxabcxx").Lines[0].Match; !reflect.DeepEqual(got, matchSpan{2, 5}) {
		t.Error("search:", got)
	}
	whole := matched(t, `a.c|d`, true, "xxabcxx", "abc", "a\nc", "d", "dd")
	var got []bool
	for _, l := range whole.Lines {
		got = append(got, l.Match != nil)
	}
	if !reflect.DeepEqual(got, []bool{false, true, true, true, false}) {
		t.Error("whole value:", got)
	}
}

func TestMatchGroups(t *testing.T) {
	result := matched(t, `(?P<level>INFO|ERROR) (x)?(\d+)`, true, "ERROR 42", "no")
	if !reflect.DeepEqual(result.Names, []string{"level", "", ""}) {
		t.Error("names:", result.Names)
	}
	want := []lineMatch{{Match: matchSpan{0, 8}, Groups: []matchSpan{{0, 5}, nil, {6, 8}}}, {}}
	if !reflect.DeepEqual(result.Lines, want) {
		t.Errorf("lines: %+v", result.Lines)
	}
}

func TestMatchPositionsAreOfTheBrowser(t *testing.T) {
	// Cyrillic takes 2 bytes and 1 code unit, the emoji 4 bytes and 2 code units.
	got := matched(t, `ошибка (\d)`, false, "я😀 ошибка 7").Lines[0]
	want := lineMatch{Match: matchSpan{4, 12}, Groups: []matchSpan{{11, 12}}}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("%+v", got)
	}
}

func TestMatchBadRegex(t *testing.T) {
	for _, expression := range []string{`(a`, `a)(b`, `(?=a)`} {
		for _, wholeValue := range []bool{false, true} {
			result := matched(t, expression, wholeValue, "a")
			if !strings.Contains(result.Error, "error parsing regexp") || strings.Contains(result.Error, "^(?s:") || len(result.Lines) != 0 {
				t.Errorf("%s: %+v", expression, result)
			}
		}
	}
}

func TestMatchLimits(t *testing.T) {
	if _, err := matchLines("a", false, make([]string, maxMatchLines+1), nil); err == nil {
		t.Error("too many lines are taken")
	}
	if _, err := matchLines(strings.Repeat("(a)", maxMatchGroups+1), false, nil, nil); err == nil {
		t.Error("too many groups are taken")
	}
	post := func(contentType, body string) int {
		r := httptest.NewRequest(http.MethodPost, "/api/match", strings.NewReader(body))
		r.Header.Set("Content-Type", contentType)
		w := httptest.NewRecorder()
		serveMatch(w, r)
		return w.Code
	}
	for body, want := range map[string]int{
		`{"regex":"a","wholeValue":false,"lines":["a"]}`:                      http.StatusOK,
		`{"regex":"a","lines":["` + strings.Repeat("a", maxMatchBody) + `"]}`: http.StatusBadRequest,
		`{"regex":"a","other":1}`:                                             http.StatusBadRequest,
	} {
		if got := post("application/json", body); got != want {
			t.Errorf("%.40s: %d, want %d", body, got, want)
		}
	}
	if got := post("text/plain", `{}`); got != http.StatusBadRequest {
		t.Error("text/plain:", got)
	}
}
