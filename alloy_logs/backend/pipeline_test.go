package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/grafana/alloy/syntax/parser"
)

const sample = `// Sink.
loki.write "default" {
  endpoint {
    url = sys.env("LOKI_URL")
  }
}

loki.process "p" {
  forward_to = [loki.write.default.receiver] // trailing, not a stage comment

  // Outer frame,
  // two lines: ключ.
  stage.match {
    selector = ` + "`" + `{a="1"}` + "`" + `
    stage.match {
      selector = "{b=\"2\"}"
      stage.static_labels {
        values = { x = "}" }
      }
    }
    stage.drop { older_than = "1h" }
  }
  stage.metrics {
    metric.counter {
      name   = "n"
      action = "inc"
    }
  }
}
`

func walk(stages []Stage, f func(Stage)) {
	for _, s := range stages {
		f(s)
		walk(s.Stages, f)
	}
}

// checkRanges verifies what editing relies on: every range is exactly the element's text and parses on its own.
func checkRanges(t *testing.T, data []byte, files []File) int {
	t.Helper()
	count := 0
	for _, f := range files {
		if f.Error != "" {
			t.Fatalf("%s: %s", f.Name, f.Error)
		}
		for _, c := range f.Components {
			walk(c.Stages, func(s Stage) {
				count++
				if string(data[s.Start:s.End]) != s.Raw || !strings.HasPrefix(s.Raw, "stage."+s.Type) || !strings.HasSuffix(s.Raw, "}") {
					t.Errorf("stage %s at line %d: wrong range %q", s.Type, s.Line, s.Raw)
				}
				if _, err := parser.ParseFile("stage", []byte(s.Raw)); err != nil {
					t.Errorf("stage %s at line %d does not parse alone: %v", s.Type, s.Line, err)
				}
				for _, a := range s.Args {
					if a.Start < s.Start || a.End > s.End || string(data[a.Start:a.End]) != a.Raw {
						t.Errorf("stage %s line %d: wrong range of %s", s.Type, s.Line, a.Name)
					}
					if a.Args == nil {
						if _, err := parser.ParseExpression(a.Raw); err != nil {
							t.Errorf("argument %s %q: %v", a.Name, a.Raw, err)
						}
					}
				}
			})
		}
	}
	return count
}

func TestNestingCommentsAndRefs(t *testing.T) {
	for _, newline := range []string{"\n", "\r\n"} {
		data := []byte(strings.ReplaceAll(sample, "\n", newline))
		files := parseFiles(map[string][]byte{"a.alloy": data})
		if n := checkRanges(t, data, files); n != 5 {
			t.Fatalf("stages: %d", n)
		}
		process := files[0].Components[1]
		outer := process.Stages[0]
		if outer.Comment != "Outer frame,\ntwo lines: ключ." {
			t.Errorf("comment %q", outer.Comment)
		}
		if len(outer.Args) != 1 || outer.Args[0].Name != "selector" || len(outer.Stages) != 2 || outer.Stages[0].Stages[0].Type != "static_labels" {
			t.Errorf("nesting: %+v", outer)
		}
		if metric := process.Stages[1].Args[0]; metric.Name != "metric.counter" || len(metric.Args) != 2 {
			t.Errorf("inner block: %+v", metric)
		}
		if len(process.Refs) != 1 || process.Refs[0] != (Ref{Target: "loki.write.default", Export: "receiver", Attr: "forward_to"}) {
			t.Errorf("refs: %+v", process.Refs)
		}
		if files[0].Components[0].Comment != "Sink." {
			t.Errorf("component comment %q", files[0].Components[0].Comment)
		}
	}
}

func TestParseError(t *testing.T) {
	files := parseFiles(map[string][]byte{"bad.alloy": []byte("broken {"), "good.alloy": []byte(sample)})
	if files[0].Error == "" || files[1].Error != "" || len(files[1].Components) != 2 {
		t.Errorf("%+v", files)
	}
}

// TestRealFiles runs the range checks on a real config folder: ALLOY_CONFIG_DIR=<folder> go test ./...
func TestRealFiles(t *testing.T) {
	dir := os.Getenv("ALLOY_CONFIG_DIR")
	if dir == "" {
		t.Skip("ALLOY_CONFIG_DIR not set")
	}
	config, err := readDir(dir)
	if err != nil || len(config) == 0 {
		t.Fatalf("no files: %v", err)
	}
	for name, data := range config {
		t.Logf("%s: %d stages", name, checkRanges(t, data, parseFiles(map[string][]byte{name: data})))
	}
}

func TestHandler(t *testing.T) {
	config, running := t.TempDir(), t.TempDir()
	write := func(dir, name, content string) {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	write(config, "a.alloy", sample)
	write(running, "a.alloy", sample)
	write(running, generatedFile, "logging {}\n")
	get := func(method string) (int, string) {
		w := httptest.NewRecorder()
		handler(&saver{configDir: config, runningDir: running}, &dryRunner{}, nil).ServeHTTP(w, httptest.NewRequest(method, "/api/pipeline", nil))
		return w.Code, w.Body.String()
	}
	if code, body := get(http.MethodGet); code != 200 || !strings.Contains(body, `"stale":false`) {
		t.Error(code, body)
	}
	write(config, "b.alloy", "")
	if _, body := get(http.MethodGet); !strings.Contains(body, `"stale":true`) {
		t.Error("a new file must make the config stale")
	}
	if code, _ := get(http.MethodPost); code != http.StatusMethodNotAllowed {
		t.Error("only GET is allowed, got", code)
	}
}

func TestCommentStart(t *testing.T) {
	for _, eol := range []string{"\n", "\r\n"} {
		src := strings.ReplaceAll("// one\n// ключ\nloki.process \"p\" {\n  // far\n\n  stage.cri {}\n\t// near\n\tstage.docker {}\n}\n", "\n", eol)
		c := parseFiles(map[string][]byte{"a.alloy": []byte(src)})[0].Components[0]
		got := []int{c.CommentStart, c.Stages[0].CommentStart, c.Stages[1].CommentStart}
		want := []int{0, strings.Index(src, "  stage.cri"), strings.Index(src, "\t// near")}
		for i := range want {
			if got[i] != want[i] {
				t.Errorf("eol %q, element %d: commentStart %d, want %d", eol, i, got[i], want[i])
			}
		}
	}
}

func TestTruncateRulesAreArgs(t *testing.T) {
	data := []byte("loki.process \"t\" {\n\tstage.truncate {\n\t\trule {\n\t\t\tlimit = \"1KiB\"\n\t\t}\n\t}\n}\n")
	stage := parseFiles(map[string][]byte{"a.alloy": data})[0].Components[0].Stages[0]
	if len(stage.Args) != 1 || stage.Args[0].Name != "rule" || len(stage.Args[0].Args) != 1 {
		t.Errorf("rules of truncate: %+v", stage.Args)
	}
}

func TestRulesAndComponentArgs(t *testing.T) {
	for _, name := range []string{"loki.relabel", "discovery.relabel", "prometheus.relabel"} {
		src := []byte(name + " \"a\" {\n\tforward_to = []\n\t// Ключ.\n\trule {\n\t\ttarget_label = \"x\"\n\t}\n\t// rule {}\n\n\trule {}\n}\n")
		c := parseFiles(map[string][]byte{"a.alloy": src})[0].Components[0]
		if len(c.Rules) != 2 || c.Rules[0].Comment != "Ключ." || c.Rules[1].Comment != "" {
			t.Fatalf("%s rules: %+v", name, c.Rules)
		}
		for _, n := range []Node{c.Node, c.Rules[0].Node, c.Rules[1].Node} {
			if string(src[n.Start:n.End]) != n.Raw {
				t.Errorf("%s: wrong range %q", name, n.Raw)
			}
		}
		arg := c.Rules[0].Args[0]
		if len(c.Args) != 1 || c.Args[0].Name != "forward_to" || string(src[arg.NameStart:arg.End]) != `target_label = "x"` {
			t.Errorf("%s args: %+v %+v", name, c.Args, arg)
		}
	}
}
