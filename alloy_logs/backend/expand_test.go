package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/grafana/alloy/syntax/ast"
	"github.com/grafana/alloy/syntax/parser"
)

const appLog = "// title: App log\n" +
	"// param: containers Containers\n" +
	"// param: max_lines Lines of one record\n" +
	"// param: app Name\n" +
	"// param: drop_debug Drop debug lines\n" +
	"\n" +
	"// The application log.\n" +
	"stage.match {\n" +
	"  selector = \"${containers}\"\n" +
	"\n" +
	"  stage.multiline {\n" +
	"    firstline = `^\\d`\n" +
	"    max_lines = \"${max_lines}\"\n" +
	"  }\n" +
	"  stage.slot \"before_levels\" {}\n" +
	"  // if: app\n" +
	"  stage.static_labels {\n" +
	"    values = { app = \"${app}\" }\n" +
	"  }\n" +
	"  // if: drop_debug\n" +
	"  stage.drop {\n" +
	"    source = \"level\"\n" +
	"    value  = \"debug\"\n" +
	"  }\n" +
	"  stage.replace {\n" +
	"    expression = \"(token=\\\\S+)\"\n" +
	"    replace    = \"${1}\"\n" +
	"  }\n" +
	"}\n"

const appConfig = "loki.process \"journal\" {\n" +
	"  forward_to = []\n" +
	"\n" +
	"  // Both applications.\n" +
	"  stage.use \"app_log\" {\n" +
	"    containers = `{container_name=~\"app_(a|b)\"}`\n" +
	"    max_lines  = 64\n" +
	"    slot \"before_levels\" {\n" +
	"      stage.decolorize {}\n" +
	"      stage.match {\n" +
	"        selector = `{a=\"b\"}`\n" +
	"        stage.output { source = \"m\" }\n" +
	"      }\n" +
	"    }\n" +
	"  }\n" +
	"}\n"

func expandOne(t *testing.T, config string, blocks map[string]string) (string, *Expansion, error) {
	t.Helper()
	b := map[string][]byte{}
	for name, text := range blocks {
		b[name] = []byte(text)
	}
	x, err := expand(map[string][]byte{"a.alloy": []byte(config)}, b)
	if err != nil {
		return "", nil, err
	}
	return string(x.Files["a.alloy"]), x, nil
}

func TestExpandText(t *testing.T) {
	want := "loki.process \"journal\" {\n" +
		"  forward_to = []\n" +
		"\n" +
		"  // Both applications.\n" +
		"  // The application log.\n" +
		"  stage.match {\n" +
		"    selector = `{container_name=~\"app_(a|b)\"}`\n" +
		"\n" +
		"    stage.multiline {\n" +
		"      firstline = `^\\d`\n" +
		"      max_lines = 64\n" +
		"    }\n" +
		"    stage.decolorize {}\n" +
		"    stage.match {\n" +
		"      selector = `{a=\"b\"}`\n" +
		"      stage.output { source = \"m\" }\n" +
		"    }\n" +
		"    stage.replace {\n" +
		"      expression = \"(token=\\\\S+)\"\n" +
		"      replace    = \"${1}\"\n" +
		"    }\n" +
		"  }\n" +
		"}\n"
	for _, nl := range []string{"\n", "\r\n"} {
		crlf := func(s string) string { return strings.ReplaceAll(s, "\n", nl) }
		got, _, err := expandOne(t, crlf(appConfig), map[string]string{"app_log.stages": crlf(appLog)})
		if err != nil {
			t.Fatal(err)
		}
		if got != crlf(want) {
			t.Errorf("got:\n%q\nwant:\n%q", got, crlf(want))
		}
	}
}

func TestExpandMap(t *testing.T) {
	_, x, err := expandOne(t, appConfig, map[string]string{"app_log.stages": appLog})
	if err != nil {
		t.Fatal(err)
	}
	use := &Source{"a.alloy", 5}
	def := func(line, at, end int) Origin { return Origin{at, end, Source{"blocks/app_log.stages", line}, use} }
	own := func(line, at, end int) Origin { return Origin{at, end, Source{"a.alloy", line}, use} }
	want := []Origin{def(8, 6, 22), def(11, 9, 12), own(9, 13, 13), own(10, 14, 17), own(12, 16, 16), def(25, 18, 21)}
	if !reflect.DeepEqual(x.Stages["a.alloy"], want) {
		t.Errorf("%+v", x.Stages["a.alloy"])
	}
}

func TestExpandSwitches(t *testing.T) {
	blocks := map[string]string{"app_log.stages": appLog}
	place := func(more string) string {
		got, _, err := expandOne(t, "loki.process \"p\" {\n  stage.use \"app_log\" {\n containers = `{a=\"b\"}`\n max_lines = 1\n"+
			more+"  }\n}\n", blocks)
		if err != nil {
			t.Fatal(err)
		}
		return got
	}
	for more, want := range map[string][2]bool{
		"":                                 {false, false},
		"app = \"\"\ndrop_debug = false\n": {false, false},
		"app = \"x\"\n":                    {true, false},
		"drop_debug = true\n":              {false, true},
	} {
		got := place(more)
		if strings.Contains(got, "stage.static_labels") != want[0] || strings.Contains(got, "stage.drop") != want[1] ||
			strings.Contains(got, "if: app") != want[0] || strings.Contains(got, "stage.slot") {
			t.Errorf("%q:\n%s", more, got)
		}
	}
}

// expandedString returns the value of the attribute of the first stage after expansion.
func expandedString(t *testing.T, stage, attr, given string) string {
	t.Helper()
	got, _, err := expandOne(t, "loki.process \"p\" {\nstage.use \"b\" {\nv = "+given+"\n}\n}\n",
		map[string]string{"b.stages": "// param: v V\n" + stage + "\n"})
	if err != nil {
		t.Fatal(err)
	}
	tree, err := parser.ParseFile("a.alloy", []byte(got))
	if err != nil {
		t.Fatal(err, got)
	}
	body := tree.Body[0].(*ast.BlockStmt).Body[0].(*ast.BlockStmt).Body
	s, ok := literalString(body, attr)
	if !ok {
		s = attributeText(got, body, attr)
	}
	return s
}

func attributeText(src string, body ast.Body, name string) string {
	start, end := span(attribute(body, name).Value)
	return src[start:end]
}

func TestExpandValues(t *testing.T) {
	const nasty = "q\"b\\s`t\nn"
	const quoted = `"q\"b\\s` + "`" + `t\nn"`
	plain := `stage.output { source = "<${v}>" }`
	raw := "stage.output { source = `<${v}>` }"
	logql := `stage.match { selector = "{a=\"${v}\"}" }`
	logqlRaw := "stage.match { selector = `{a=\"${v}\"} |= \"x\"` }"
	outside := "stage.match { selector = `{${v}}` }"
	for _, c := range []struct{ name, stage, attr, given, want string }{
		{"whole string", `stage.output { source = "${v}" }`, "source", quoted, nasty},
		{"whole raw", "stage.output { source = `${v}` }", "source", quoted, nasty},
		{"number", `stage.multiline { max_lines = "${v}" }`, "max_lines", "-5", "-5"},
		{"bool", `stage.multiline { trim = "${v}" }`, "trim", "true", "true"},
		{"number inside", plain, "source", "7", "<7>"},
		{"bool inside", plain, "source", "false", "<false>"},
		{"alloy string", plain, "source", quoted, "<" + nasty + ">"},
		{"raw stays raw", raw, "source", `"a\\d\"\n"`, "<a\\d\"\n>"},
		{"raw with a backtick", raw, "source", quoted, "<" + nasty + ">"},
		{"logql", logql, "selector", quoted, `{a="q\"b\\s` + "`" + `t\nn"}`},
		{"logql in raw", logqlRaw, "selector", quoted, `{a="q\"b\\s` + "`" + `t\nn"} |= "x"`},
		{"logql in backticks", "stage.match { selector = \"{a=`${v}`}\" }", "selector", `"x\\d\""`, "{a=`x\\d\"`}"},
		{"logql after a quote", `stage.match { selector = "{a=\"\\\"\", b=\"${v}\"}" }`, "selector", `"\""`, `{a="\"", b="\""}`},
		{"logql outside quotes", outside, "selector", "`a=\"b\"`", `{a="b"}`},
		{"two", `stage.output { source = "${v}-${v}" }`, "source", `"${v}"`, "${v}-${v}"},
		{"not declared", `stage.output { source = "${w} ${v}" }`, "source", `"x"`, "${w} x"},
		{"an object", `stage.labels { values = { a = "${v}" } }`, "values", `"x"`, `{ a = "x" }`},
	} {
		if got := expandedString(t, c.stage, c.attr, c.given); got != c.want {
			t.Errorf("%s: got %q, want %q", c.name, got, c.want)
		}
	}
}

func TestExpandMultiline(t *testing.T) {
	got, _, err := expandOne(t, "loki.process \"p\" {\n\tstage.use \"b\" {\n\t\tv = `1\n2`\n\t\tslot \"s\" {\n\t\t\tstage.output { source = `3\n\n4` }\n\t\t}\n\t}\n}\n",
		map[string]string{"b.stages": "// param: v V\nstage.output {\n  source = \"${v}\"\n  x = `5\n6`\n}\nstage.slot \"s\" {}\n"})
	want := "loki.process \"p\" {\n\tstage.output {\n\t  source = `1\n2`\n\t  x = `5\n6`\n\t}\n\tstage.output { source = `3\n\n4` }\n}\n"
	if err != nil || got != want {
		t.Errorf("%v\n%q", err, got)
	}
}

func TestExpandPlaces(t *testing.T) {
	blocks := map[string]string{"two.stages": "stage.decolorize {}\nstage.cri {}\n", "broken.stages": "stage."}
	got, x, err := expandOne(t, "loki.process \"p\" {\n  stage.match {\n    selector = `{a=\"b\"}`\n    stage.use \"two\" {}\n  }\n}\n", blocks)
	if err != nil || !strings.Contains(got, "    stage.decolorize {}\n    stage.cri {}\n  }") || len(x.Stages["a.alloy"]) != 3 {
		t.Error(err, got)
	}
	// Without a stage.use a file is not touched, even when it cannot be parsed.
	for _, text := range []string{"loki.process \"p\" {\r\n\tstage.cri{}  \r\n}", "broken {", "// stage.use\n"} {
		if got, x, err := expandOne(t, text, blocks); err != nil || got != text || len(x.Stages) != 0 {
			t.Errorf("%q: %q %v", text, got, err)
		}
	}
}

func TestExpandErrors(t *testing.T) {
	in := func(use string) string { return "loki.process \"p\" {\n" + use + "\n}\n" }
	def := "// param: v V\nstage.output { source = \"${v}\" }\nstage.slot \"s\" {}\n"
	good := in(`stage.use "b" { v = "x" }`)
	for _, c := range []struct{ config, def, want string }{
		{in(`stage.use "no" {}`), def, `a.alloy:2: unknown block "no"`},
		{in(`stage.use "b" {}`), def, `a.alloy:2: block "b" needs the parameter "v"`},
		{in(`stage.use "b" { w = 1 }`), def, `a.alloy:2: block "b" has no parameter "w"`},
		{in("stage.use \"b\" {\nv = 1\nv = 2\n}"), def, `a.alloy:4: parameter "v" is given twice`},
		{in(`stage.use "b" { v = sys.env("X") }`), def, `a.alloy:2: parameter "v" must be`},
		{in(`stage.use "b" { v = [1] }`), def, `a.alloy:2: parameter "v" must be`},
		{in("stage.use \"b\" {\nv = 1\nslot \"t\" {}\n}"), def, `a.alloy:4: block "b" has no slot "t"`},
		{in("stage.use \"b\" {\nv = 1\nslot \"s\" {}\nslot \"s\" {}\n}"), def, `a.alloy:5: slot "s" is given twice`},
		{in("stage.use \"b\" {\nv = 1\nother {}\n}"), def, `a.alloy:4: stage.use takes`},
		{in("stage.use \"b\" {\nv = 1\nslot \"s\" {\nstage.use \"b\" {}\n}\n}"), def, `a.alloy:5: stage.use is not allowed in a slot`},
		{in("stage.use \"b\" {\nv = 1\nslot \"s\" {\nstage.match {\nstage.use \"b\" {}\n}\n}\n}"), def, `a.alloy:6: stage.use is not allowed`},
		{in("stage.use \"b\" {\nv = 1\nslot \"s\" {\nrule {}\n}\n}"), def, `a.alloy:5: a slot holds stages only`},
		{"loki.relabel \"r\" {\nstage.use \"b\" {}\n}\n", def, `a.alloy:2: stage.use belongs in`},
		{"loki.process \"p\" {\nstage.use \"b\" {", def, `cannot expand: a.alloy:2`},
		{good, "stage.", `cannot expand: blocks/b.stages:1`},
		{good, def + "stage.use \"b\" {}\n", `blocks/b.stages:4: a definition cannot use a block`},
		{good, def + "rule {}\n", `blocks/b.stages:4: a definition holds stages only`},
		{good, def + "stage.slot \"s\" {}\n", `blocks/b.stages:4: slot "s" is there twice`},
		{good, def + "stage.slot \"t\" { x = 1 }\n", `blocks/b.stages:4: a slot is written`},
		{good, "// param: w W\n" + def, `blocks/b.stages: parameter "w" is declared but not used`},
		{good, "// param: v W\n" + def, `blocks/b.stages:2: parameter "v" is declared twice`},
		{good, "// param: a-b W\n" + def, `blocks/b.stages:1: "a-b" is not a parameter name`},
		{good, def + "// if: w\nstage.cri {}\n", `blocks/b.stages:5: // if: names "w"`},
		{in(`stage.use "b" { v = "a` + "`" + `" }`), "// param: v V\nstage.match { selector = \"{a=`${v}`}\" }\n",
			`blocks/b.stages:2: parameter "v" has a backtick and stands in a LogQL backtick string (used in a.alloy:2)`},
		{in(`stage.use "b" { v = 1 }`), "// param: v V\nstage.labels { values = { \"${v}\" = \"\" } }\n", `a.alloy: the expansion cannot be parsed`},
	} {
		_, _, err := expandOne(t, c.config, map[string]string{"b.stages": c.def})
		if err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("want %q, got %v", c.want, err)
		}
	}
}

// madeUp writes a config folder with blocks and returns it.
func madeUp(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	if err := os.Mkdir(filepath.Join(dir, "blocks"), 0o755); err != nil {
		t.Fatal(err)
	}
	for name, text := range map[string]string{
		"a.alloy":               appConfig,
		"b.alloy":               "loki.process \"other\" {\n  forward_to = []\n  stage.cri {}\n}\n",
		"blocks/app_log.stages": appLog,
		"blocks/Bad.stages":     "not read",
		"blocks/note.txt":       "not read",
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(text), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

func TestExpandCommand(t *testing.T) {
	dir, out := madeUp(t), t.TempDir()
	if err := expandCommand(dir, out); err != nil {
		t.Fatal(err)
	}
	files, err := readDir(out)
	if err != nil {
		t.Fatal(err)
	}
	entries, _ := os.ReadDir(out)
	if len(entries) != 2 || strings.Contains(string(files["a.alloy"]), "stage.use") || !strings.HasPrefix(string(files["b.alloy"]), "loki.process") {
		t.Error(entries, string(files["a.alloy"]))
	}
	// Alloy itself takes the expansion. Run with ALLOY=<alloy binary>.
	alloy := os.Getenv("ALLOY")
	if alloy == "" {
		t.Skip("ALLOY is not set")
	}
	if msg, err := exec.Command(alloy, "validate", out).CombinedOutput(); err != nil {
		t.Fatal(err, string(msg))
	}
}
