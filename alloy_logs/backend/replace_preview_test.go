package main

import (
	"reflect"
	"strings"
	"testing"
)

func replaced(t *testing.T, expression, replacement, line string) replacedLine {
	t.Helper()
	result, err := matchLines(expression, false, []string{line}, &replacement)
	if err != nil || result.Error != "" || result.Lines[0].Replaced == nil {
		t.Fatal(err, result.Error, "not replaced")
	}
	return *result.Lines[0].Replaced
}

// The cases of replace_test.go (component/loki/process/stages, v1.23.0) that have no template.
func TestReplaceLikeAlloy(t *testing.T) {
	const rest = ` [25/Jan/2000:14:00:01 -0500] "GET /1986.js HTTP/1.1" 200 932 "-" "Mozilla/5.0 (Windows; U; Windows NT 5.1; de; rv:1.9.1.7) Gecko/20091221 Firefox/3.5.7 GTB6"`
	const access = `11.11.11.11 - frank` + rest
	const post = `11.11.11.11 - "POST /loki/api/push/ HTTP/1.1" 200 932`
	for _, c := range []struct{ expression, replacement, line, want string }{
		{`11.11.11.11 - (\S+) .*`, "dummy", access, `11.11.11.11 - dummy` + rest},
		// The stage with source reads the extracted value msg.
		{`\S+ - "POST (\S+) .*`, "/loki/api/v1/push/", post, `11.11.11.11 - "POST /loki/api/v1/push/ HTTP/1.1" 200 932`},
		{`11.11.11.11 - (\S+\s)`, "", access, `11.11.11.11 - ` + strings.TrimPrefix(rest, " ")},
		{`(a|b|c)`, "", "abc", ""},
	} {
		if got := replaced(t, c.expression, c.replacement, c.line).After; got != c.want {
			t.Errorf("%s:\n got %s\nwant %s", c.expression, got, c.want)
		}
	}
}

func TestReplaceOnlyGroupsInEveryMatch(t *testing.T) {
	// The outer group covers the inner one; a group that took no part is left out; the template is text.
	got := replaced(t, `id=((\d)\d)(x)?`, "{{ .Value }}", "я id=12 😀 id=34")
	want := replacedLine{
		Spans:    []matchSpan{{5, 7}, {14, 16}},
		After:    "я id={{ .Value }} 😀 id={{ .Value }}",
		Inserted: []matchSpan{{5, 17}, {24, 36}},
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("%+v", got)
	}
}

func TestReplaceWithoutGroupChangesNothing(t *testing.T) {
	got := replaced(t, `\d+`, "N", "a 1 b 2")
	if got.After != "a 1 b 2" || len(got.Spans) != 0 || len(got.Inserted) != 0 {
		t.Errorf("%+v", got)
	}
}

func TestReplaceIsLimited(t *testing.T) {
	long := strings.Repeat("x", maxReplaced/10)
	if _, err := matchLines(`(a)`, false, []string{strings.Repeat("a", 20)}, &long); err == nil {
		t.Error("no limit on the result")
	}
}
