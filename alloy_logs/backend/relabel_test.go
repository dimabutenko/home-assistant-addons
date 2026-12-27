package main

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"maps"
	"math/rand/v2"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

// rulesOf decodes the rules written in the body of one component.
func rulesOf(t *testing.T, body string) []relabelRule {
	t.Helper()
	files := parseFiles(map[string][]byte{"a.alloy": []byte("loki.relabel \"r\" {\n" + body + "\n}\n")})
	if files[0].Error != "" {
		t.Fatal(files[0].Error)
	}
	return decodeRules(files[0].Components[0].Rules)
}

func oneSet(t *testing.T, kind ruleSetKind, body string, labels map[string]string) replayed {
	t.Helper()
	return replay([]ruleSet{{"c", kind, rulesOf(t, body)}}, labels)
}

func TestRelabelActions(t *testing.T) {
	in := map[string]string{"app": "Web", "host": "box-1", "__meta_unit": "a.service", "empty": ""}
	without := func(names []string, more ...string) map[string]string {
		out := maps.Clone(in)
		delete(out, "empty")
		for _, name := range names {
			delete(out, name)
		}
		for i := 0; i < len(more); i += 2 {
			out[more[i]] = more[i+1]
		}
		return out
	}
	for name, c := range map[string]struct {
		rule string
		want map[string]string // nil: dropped
	}{
		"defaults":             {`source_labels = ["app", "host"]` + "\n" + `target_label = "both"`, without(nil, "both", "Web;box-1")},
		"no source labels":     {`target_label = "app"` + "\n" + `replacement = "x"`, without(nil, "app", "x")},
		"separator":            {`source_labels = ["app", "host"]` + "\n" + `separator = "/"` + "\n" + `target_label = "both"`, without(nil, "both", "Web/box-1")},
		"groups":               {`source_labels = ["host"]` + "\n" + `regex = "(.*)-(\\d+)"` + "\n" + `target_label = "n_${2}"` + "\n" + `replacement = "$1"`, without(nil, "n_1", "box")},
		"no match":             {`source_labels = ["host"]` + "\n" + `regex = "box"` + "\n" + `target_label = "app"`, without(nil)},
		"empty removes":        {`source_labels = ["missing"]` + "\n" + `target_label = "app"`, without([]string{"app"})},
		"invalid target":       {`source_labels = ["app"]` + "\n" + `target_label = "a.b"`, without(nil)},
		"invalid from a value": {`source_labels = ["host"]` + "\n" + `target_label = "${1}"`, without(nil)},
		"keep":                 {`action = "keep"` + "\n" + `source_labels = ["app"]` + "\n" + `regex = "Web"`, without(nil)},
		"keep anchored":        {`action = "keep"` + "\n" + `source_labels = ["app"]` + "\n" + `regex = "We"`, nil},
		"drop":                 {`action = "drop"` + "\n" + `source_labels = ["app"]` + "\n" + `regex = "W.*"`, nil},
		"drop no match":        {`action = "drop"` + "\n" + `source_labels = ["app"]` + "\n" + `regex = "x"`, without(nil)},
		"keepequal":            {`action = "keepequal"` + "\n" + `source_labels = ["app"]` + "\n" + `target_label = "host"`, nil},
		"dropequal":            {`action = "dropequal"` + "\n" + `source_labels = ["app"]` + "\n" + `target_label = "app"`, nil},
		"lowercase":            {`action = "lowercase"` + "\n" + `source_labels = ["app"]` + "\n" + `target_label = "app"`, without(nil, "app", "web")},
		"uppercase":            {`action = "uppercase"` + "\n" + `source_labels = ["app"]` + "\n" + `target_label = "app"`, without(nil, "app", "WEB")},
		// The value Prometheus 0.316.0 gives: the last 8 bytes of the MD5 sum, modulo 1000.
		"hashmod":   {`action = "hashmod"` + "\n" + `source_labels = ["host"]` + "\n" + `modulus = 1000` + "\n" + `target_label = "shard"`, without(nil, "shard", "473")},
		"labelmap":  {`action = "labelmap"` + "\n" + `regex = "__meta_(.+)"`, without(nil, "unit", "a.service")},
		"labeldrop": {`action = "labeldrop"` + "\n" + `regex = "ho.*|__meta_.*"`, without([]string{"host", "__meta_unit"})},
		"labelkeep": {`action = "labelkeep"` + "\n" + `regex = "app"`, without([]string{"host", "__meta_unit"})},
	} {
		t.Run(name, func(t *testing.T) {
			got := oneSet(t, relabelRules, "rule {\n"+c.rule+"\n}", in)
			if got.err != nil {
				t.Fatal(got.err)
			}
			if c.want == nil {
				if got.dropped == nil || *got.dropped != (ruleRef{"c", 1}) || len(got.forwarded) != 0 || !got.steps[0].Dropped {
					t.Fatalf("not dropped by the rule: %+v", got)
				}
				return
			}
			if got.dropped != nil || !maps.Equal(got.forwarded[0], c.want) || !maps.Equal(got.steps[0].Labels, c.want) {
				t.Fatalf("got %+v, want %v", got, c.want)
			}
		})
	}
}

func TestRelabelLabelMapOrder(t *testing.T) {
	// Both become `x`: the one which comes last wins, and the labels it began with come by name.
	got := oneSet(t, relabelRules, "rule {\naction = \"labelmap\"\nregex = \"[ab]_(x)\"\n}", map[string]string{"b_x": "2", "a_x": "1"})
	if got.forwarded[0]["x"] != "2" {
		t.Fatal(got.forwarded[0])
	}
}

func TestRelabelChain(t *testing.T) {
	drop := "rule {\naction = \"drop\"\nsource_labels = [\"app\"]\nregex = \"noisy\"\n}\n"
	mark := "rule {\ntarget_label = \"seen\"\nreplacement = \"yes\"\n}\n"
	chain := func(kind ruleSetKind, app string) replayed {
		return replay([]ruleSet{
			{"source", kind, rulesOf(t, "rule {\ntarget_label = \"__tmp\"\nreplacement = \"1\"\n}\n"+drop+mark)},
			{"next", relabelRules, rulesOf(t, mark+"rule {\nsource_labels = [\"__tmp\"]\ntarget_label = \"tmp\"\n}\n")},
		}, map[string]string{"app": app})
	}

	// The sources take the `__` labels away before the next component.
	got := chain(journalRules, "web")
	if got.dropped != nil || len(got.steps) != 5 || !maps.Equal(got.forwarded[1], map[string]string{"app": "web", "seen": "yes"}) {
		t.Fatalf("kept: %+v", got)
	}
	if got.steps[0].Labels["__tmp"] != "1" || got.steps[3].ruleRef != (ruleRef{"next", 1}) {
		t.Fatalf("steps: %+v", got.steps)
	}
	got = chain(apiRules, "noisy")
	if got.dropped == nil || *got.dropped != (ruleRef{"source", 2}) || len(got.steps) != 2 {
		t.Fatalf("dropped: %+v", got)
	}
	got = chain(syslogRules, "noisy")
	if got.dropped != nil || !got.steps[1].Dropped || got.steps[2].Component != "next" {
		t.Fatalf("syslog: %+v", got)
	}
	// The rules after the one which stopped are not run.
	if !maps.Equal(got.forwarded[0], map[string]string{"app": "noisy"}) {
		t.Fatalf("syslog labels: %v", got.forwarded[0])
	}
}

func TestRelabelNoLabelsLeft(t *testing.T) {
	only := map[string]string{"__x": "1"}
	for kind, dropped := range map[ruleSetKind]bool{journalRules: true, apiRules: false, syslogRules: false, relabelRules: false} {
		if got := oneSet(t, kind, "", only); (got.dropped != nil) != dropped {
			t.Errorf("kind %d with __ labels only: %+v", kind, got)
		}
	}
	for kind, dropped := range map[ruleSetKind]bool{journalRules: true, apiRules: true, syslogRules: false, relabelRules: true} {
		got := oneSet(t, kind, "", map[string]string{})
		if (got.dropped != nil) != dropped || (dropped && got.dropped.Rule != 0) {
			t.Errorf("kind %d without labels: %+v", kind, got)
		}
	}
}

func TestRelabelCannotReplay(t *testing.T) {
	for name, rule := range map[string]string{
		"a value of another component": `target_label = "a"` + "\n" + `replacement = local.file.x.content`,
		"unknown action":               `action = "swap"`,
		"bad regex":                    `action = "drop"` + "\n" + `regex = "("`,
		"no modulus":                   `action = "hashmod"` + "\n" + `target_label = "a"`,
		"unknown attribute":            `nothing = 1`,
	} {
		t.Run(name, func(t *testing.T) {
			first := "rule {\ntarget_label = \"b\"\nreplacement = \"1\"\n}\n"
			got := oneSet(t, apiRules, first+"rule {\n"+rule+"\n}\n"+first, map[string]string{"app": "web"})
			if got.err == nil || got.unknown == nil || *got.unknown != (ruleRef{"c", 2}) || len(got.steps) != 1 || len(got.forwarded) != 0 || got.dropped != nil {
				t.Fatalf("got %+v", got)
			}
		})
	}
}

// The rules of the test against a real Alloy: every action, a drop in each of the two components.
const diffConfig = `
livedebugging {
  enabled = true
}

loki.relabel "source_rules" {
  forward_to = []

  rule {
    action = "labelmap"
    regex  = "__meta_(.+)"
  }
  rule {
    action        = "drop"
    source_labels = ["app"]
    regex         = "noisy|x.*"
  }
  rule {
    source_labels = ["app", "host"]
    separator     = "/"
    target_label  = "both"
  }
  rule {
    source_labels = ["host"]
    regex         = "(.+)-(\\d+)"
    target_label  = "n_${2}"
    replacement   = "$1"
  }
  rule {
    source_labels = ["level"]
    target_label  = "level"
  }
  rule {
    action        = "lowercase"
    source_labels = ["level"]
    target_label  = "level"
  }
  rule {
    action        = "uppercase"
    source_labels = ["env"]
    target_label  = "ENV_UP"
  }
  rule {
    action        = "hashmod"
    source_labels = ["both"]
    modulus       = 7
    target_label  = "shard"
  }
  rule {
    source_labels = ["app"]
    target_label  = "a.b"
  }
  rule {
    source_labels = ["host"]
    target_label  = "${1}"
  }
}

loki.source.api "in" {
  http {
    listen_address = "127.0.0.1"
    listen_port    = %d
  }
  relabel_rules = loki.relabel.source_rules.rules
  forward_to    = [loki.relabel.next.receiver]
}

loki.relabel "next" {
  forward_to = [loki.process.end.receiver]

  rule {
    action        = "keep"
    source_labels = ["env"]
    regex         = "|prod|Test"
  }
  rule {
    action        = "keepequal"
    source_labels = ["want"]
    target_label  = "flag"
  }
  rule {
    action        = "dropequal"
    source_labels = ["app"]
    target_label  = "host"
  }
  rule {
    action = "labeldrop"
    regex  = "tmp_.*"
  }
  rule {
    action = "labelmap"
    regex  = "n_(.+)"
    replacement = "num_${1}"
  }
  rule {
    action = "labelkeep"
    regex  = "app|host|level|env|ENV_UP|both|shard|num_.*|unit|want"
  }
}

loki.process "end" {
  forward_to = []

  stage.static_labels {
    values = { staged = "yes" }
  }
}
`

func freePort(t *testing.T) int {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
	return l.Addr().(*net.TCPAddr).Port
}

type messages struct {
	mu   sync.Mutex
	seen []string
}

func (m *messages) all() []string {
	m.mu.Lock()
	defer m.mu.Unlock()
	return append([]string(nil), m.seen...)
}

func follow(ctx context.Context, t *testing.T, url string) *messages {
	t.Helper()
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	if res.StatusCode != http.StatusOK {
		t.Fatalf("%s: HTTP %d", url, res.StatusCode)
	}
	m := &messages{}
	go func() {
		defer res.Body.Close()
		scanner := bufio.NewScanner(res.Body)
		scanner.Buffer(make([]byte, 64<<10), 1<<20)
		scanner.Split(splitMessages)
		for scanner.Scan() {
			if len(scanner.Bytes()) > 0 {
				m.mu.Lock()
				m.seen = append(m.seen, scanner.Text())
				m.mu.Unlock()
			}
		}
	}()
	return m
}

var (
	sourceMessage = regexp.MustCompile(`Message: ("(?:[^"\\]|\\.)*")\n  Labels:\n  - (Mapped|Dropped): +(.*)\n  - Original: (.*)`)
	labelPair     = regexp.MustCompile(`([A-Za-z_][A-Za-z0-9_]*)=("(?:[^"\\]|\\.)*")`)
)

func unquote(t *testing.T, s string) string {
	t.Helper()
	out, err := strconv.Unquote(s)
	if err != nil {
		t.Fatalf("not a quoted string: %s", s)
	}
	return out
}

func parsedLabels(t *testing.T, s string) map[string]string {
	t.Helper()
	out := map[string]string{}
	for _, m := range labelPair.FindAllStringSubmatch(s, -1) {
		out[m[1]] = unquote(t, m[2])
	}
	return out
}

// The replay against Alloy: made-up label sets through loki.source.api and a loki.relabel.
// Run with ALLOY=<patched alloy binary>.
func TestRelabelAgainstAlloy(t *testing.T) {
	alloy := os.Getenv("ALLOY")
	if alloy == "" {
		t.Skip("ALLOY is not set")
	}
	dir := t.TempDir()
	port, ui := freePort(t), freePort(t)
	config := []byte(strings.Replace(diffConfig, "%d", strconv.Itoa(port), 1))
	path := filepath.Join(dir, "config.alloy")
	if err := os.WriteFile(path, config, 0o600); err != nil {
		t.Fatal(err)
	}

	files := parseFiles(map[string][]byte{"config.alloy": config})
	rules := map[string][]relabelRule{}
	for _, c := range files[0].Components {
		rules[c.ID] = decodeRules(c.Rules)
	}
	chain := []ruleSet{
		{"loki.source.api.in", apiRules, rules["loki.relabel.source_rules"]},
		{"loki.relabel.next", relabelRules, rules["loki.relabel.next"]},
	}

	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, alloy, "run", path,
		"--server.http.listen-addr=127.0.0.1:"+strconv.Itoa(ui), "--storage.path="+filepath.Join(dir, "data"),
		"--disable-reporting")
	output, err := os.Create(filepath.Join(dir, "alloy.log"))
	if err != nil {
		t.Fatal(err)
	}
	cmd.Stdout, cmd.Stderr = output, output
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	defer func() {
		cancel()
		_ = cmd.Wait()
		output.Close()
		if t.Failed() {
			log, _ := os.ReadFile(output.Name())
			t.Logf("alloy:\n%s", log)
		}
	}()

	base := "http://127.0.0.1:" + strconv.Itoa(ui)
	for ready := false; !ready; {
		if ctx.Err() != nil {
			t.Fatal("Alloy is not ready")
		}
		time.Sleep(200 * time.Millisecond)
		if res, err := http.Get(base + "/-/ready"); err == nil {
			ready = res.StatusCode == http.StatusOK
			res.Body.Close()
		}
	}
	source := follow(ctx, t, base+"/api/v0/web/debug/loki.source.api.in")
	steps := follow(ctx, t, base+"/api/v0/web/debug/loki.process.end?steps=1")

	pool := map[string][]string{
		"app":         {"web", "Web", "noisy", "xray", "box-1", "a;b", "ü \"q\"\n", ""},
		"host":        {"box-1", "box-22", "web", "plain", "a.b-3", ""},
		"level":       {"INFO", "Warn", ""},
		"env":         {"prod", "prod", "Test", "dev", ""},
		"want":        {"1", ""},
		"flag":        {"1", "1", "1", ""},
		"tmp_x":       {"gone", ""},
		"__meta_unit": {"a.service", ""},
		"__meta_app":  {"other", "noisy", ""},
		"other":       {"o", ""},
	}
	random := rand.New(rand.NewPCG(1, 2))
	const count = 300
	inputs := map[string]map[string]string{}
	streams := []any{}
	for i := range count {
		labels := map[string]string{"id": strconv.Itoa(i)}
		for _, name := range []string{"app", "host", "level", "env", "want", "flag", "tmp_x", "__meta_unit", "__meta_app", "other"} {
			if v := pool[name][random.IntN(len(pool[name]))]; v != "" {
				labels[name] = v
			}
		}
		line := "made-up " + strconv.Itoa(i)
		inputs[line] = labels
		pairs := []string{}
		for name, v := range labels {
			pairs = append(pairs, name+"="+strconv.Quote(v))
		}
		body := map[string]any{"values": [][]string{{strconv.FormatInt(time.Now().UnixNano(), 10), line}}}
		body["stream"] = labels
		streams = append(streams, body)
	}
	body, _ := json.Marshal(map[string]any{"streams": streams})
	res, err := http.Post(fmt.Sprintf("http://127.0.0.1:%d/loki/api/v1/push", port), "application/json", strings.NewReader(string(body)))
	if err != nil {
		t.Fatal(err)
	}
	answer, _ := io.ReadAll(res.Body)
	res.Body.Close()
	if res.StatusCode/100 != 2 {
		t.Fatalf("push: HTTP %d: %s", res.StatusCode, answer)
	}

	wanted := 0
	for _, labels := range inputs {
		if replay(chain, labels).dropped == nil {
			wanted++
		}
	}
	entered := func() map[string]map[string]string {
		out := map[string]map[string]string{}
		for _, message := range steps.all() {
			var step struct {
				Stage, Line string
				Labels      map[string]string
			}
			if err := json.Unmarshal([]byte(message), &step); err != nil {
				t.Fatal(err)
			}
			if step.Stage == "0" {
				out[step.Line] = step.Labels
			}
		}
		return out
	}
	deadline := time.Now().Add(15 * time.Second)
	for (len(source.all()) < count || len(entered()) < wanted) && time.Now().Before(deadline) {
		time.Sleep(200 * time.Millisecond)
	}
	time.Sleep(2 * time.Second) // for lines which should not arrive

	inStages := entered()
	published, droppedBy := 0, map[string]int{}
	for _, message := range source.all() {
		m := sourceMessage.FindStringSubmatch(message)
		if m == nil {
			t.Fatalf("not a source message: %q", message)
		}
		published++
		line := unquote(t, m[1])
		got := replay(chain, parsedLabels(t, m[4]))
		if got.err != nil {
			t.Fatal(got.err)
		}
		if !maps.Equal(parsedLabels(t, m[4]), inputs[line]) {
			t.Errorf("%s: Original %v, pushed %v", line, parsedLabels(t, m[4]), inputs[line])
		}
		if sourceDropped := got.dropped != nil && got.dropped.Component == "loki.source.api.in"; sourceDropped != (m[2] == "Dropped") {
			t.Errorf("%s %v: Alloy %s, replay %+v", line, inputs[line], m[2], got.dropped)
		} else if !sourceDropped && !maps.Equal(parsedLabels(t, m[3]), got.forwarded[0]) {
			t.Errorf("%s %v: Mapped %v, replay %v", line, inputs[line], parsedLabels(t, m[3]), got.forwarded[0])
		}
		labels, arrived := inStages[line]
		if got.dropped != nil {
			droppedBy[fmt.Sprint(*got.dropped)]++
			if arrived {
				t.Errorf("%s %v: in the stages, replay drops it by %+v", line, inputs[line], *got.dropped)
			}
		} else if !arrived || !maps.Equal(labels, got.forwarded[1]) {
			t.Errorf("%s %v: at the stages %v (arrived: %v), replay %v", line, inputs[line], labels, arrived, got.forwarded[1])
		}
	}
	if published != count {
		t.Errorf("%d source messages of %d", published, count)
	}
	t.Logf("%d lines, %d in the stages, dropped by: %v", published, len(inStages), droppedBy)
	if len(droppedBy) < 4 || len(inStages) < 20 {
		t.Error("the made-up lines do not exercise the rules")
	}
}
