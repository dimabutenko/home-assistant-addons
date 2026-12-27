package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

const pathAlloyConfig = `
livedebugging {
  enabled = true
}

loki.relabel "rules" {
  forward_to = []

  rule {
    action        = "drop"
    source_labels = ["app"]
    regex         = "quiet"
  }
  rule {
    action        = "drop"
    source_labels = ["__syslog_message_app_name"]
    regex         = "quiet"
  }
  rule {
    source_labels = ["__syslog_message_app_name"]
    regex         = "(.+)"
    target_label  = "app"
  }
}

loki.source.api "in" {
  http {
    listen_address = "127.0.0.1"
    listen_port    = API
  }
  use_incoming_timestamp = INCOMING
  labels                 = { job = "made-up" }
  relabel_rules          = loki.relabel.rules.rules
  forward_to             = [loki.relabel.next.receiver]
}

loki.source.syslog "in" {
  listener {
    address = "127.0.0.1:SYSLOG"
    labels  = { job = "made-up" }
  }
  relabel_rules = loki.relabel.rules.rules
  forward_to    = [loki.relabel.next.receiver]
}

loki.relabel "next" {
  forward_to = [loki.process.end.receiver]

  rule {
    action        = "drop"
    source_labels = ["app"]
    regex         = "noisy"
  }
  rule {
    target_label = "seen"
    replacement  = "yes"
  }
}

loki.process "end" {
  forward_to = []

  stage.static_labels {
    values = { staged = "yes" }
  }
}
`

// The recorder against Alloy: every line of loki.source.api and .syslog is joined with its steps or dropped by the rule
// which the replay names, and the replay differs from nothing. Run with ALLOY=<patched alloy binary>.
func TestDebugPathAgainstAlloy(t *testing.T) {
	alloy := os.Getenv("ALLOY")
	if alloy == "" {
		t.Skip("ALLOY is not set")
	}
	for _, incoming := range []bool{false, true} {
		t.Run(fmt.Sprintf("incoming timestamp %t", incoming), func(t *testing.T) { testPathAgainstAlloy(t, alloy, incoming) })
	}
}

func testPathAgainstAlloy(t *testing.T, alloy string, incoming bool) {
	dir, data := t.TempDir(), t.TempDir()
	api, syslog, ui := freePort(t), freePort(t), freePort(t)
	config := strings.NewReplacer("API", strconv.Itoa(api), "SYSLOG", strconv.Itoa(syslog),
		"INCOMING", strconv.FormatBool(incoming)).Replace(pathAlloyConfig)
	path := filepath.Join(dir, "config.alloy")
	if err := os.WriteFile(path, []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, alloy, "run", path,
		"--server.http.listen-addr=127.0.0.1:"+strconv.Itoa(ui), "--storage.path="+data, "--disable-reporting")
	output, err := os.Create(filepath.Join(data, "alloy.log"))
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

	e := &debugEnv{t: t, rec: newRecorder(base, dir, ""), mux: http.NewServeMux()}
	e.rec.routes(e.mux)
	defer e.rec.stop() // before Alloy ends
	began := time.Now()
	r := httptest.NewRequest("POST", "/api/debug/recording", strings.NewReader(`{"component":"loki.process.end"}`))
	r.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	e.mux.ServeHTTP(w, r)
	if w.Code != http.StatusOK {
		t.Fatalf("start: %d %s", w.Code, w.Body)
	}
	t.Logf("Record answered after %v", time.Since(began).Round(100*time.Millisecond))

	post := func(url, contentType, body string) {
		res, err := http.Post(fmt.Sprintf("http://127.0.0.1:%d%s", api, url), contentType, strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode/100 != 2 {
			t.Fatalf("push: HTTP %d", res.StatusCode)
		}
	}
	now := strconv.FormatInt(time.Now().UnixNano(), 10)
	streams := []any{}
	// The same line at the same instant under two label sets.
	for _, l := range [][2]string{
		{"web", "plain"}, {"web", "a |;| \"b\" \\ ü"}, {"quiet", "by the source"}, {"noisy", "by the relabel"},
		{"one", "same"}, {"two", "same"},
	} {
		streams = append(streams, map[string]any{
			"stream": labels{"app": l[0]}, "values": [][]string{{now, l[1]}},
		})
	}
	body, _ := json.Marshal(map[string]any{"streams": streams})
	post("/loki/api/v1/push", "application/json", string(body))
	post("/loki/api/v1/raw", "text/plain", "raw line\n")

	conn, err := net.Dial("tcp", "127.0.0.1:"+strconv.Itoa(syslog))
	if err != nil {
		t.Fatal(err)
	}
	for _, l := range [][2]string{{"web", "from syslog |;| ü"}, {"quiet", "ignored drop"}, {"noisy", "dropped later"}} {
		fmt.Fprintf(conn, "<13>1 2026-01-02T03:04:05.123456Z host %s - - - %s\n", l[0], l[1])
	}
	conn.Close()

	// arrived, or the component and rule which drops.
	want := map[string]string{
		"plain": "arrived", "a |;| \"b\" \\ ü": "arrived", "same": "arrived", "raw line": "arrived",
		"by the source": "loki.source.api.in 1", "by the relabel": "loki.relabel.next 1",
		"from syslog |;| ü": "arrived", "ignored drop": "arrived", "dropped later": "loki.relabel.next 1",
	}
	const count = 10
	var s recordState
	for deadline := time.Now().Add(15 * time.Second); ; time.Sleep(200 * time.Millisecond) {
		s = e.state(0)
		done := 0
		for _, entry := range s.Entries {
			if entry.Source != "" && (entry.Arrived || entry.Dropped != nil) {
				done++
			}
		}
		if done == count || time.Now().After(deadline) {
			break
		}
	}
	time.Sleep(2 * time.Second) // for what should not come
	s = e.state(0)
	if s.SourceErrors != nil || !s.Running || len(s.Entries) != count {
		t.Errorf("errors %v, running %t %s, %d entries", s.SourceErrors, s.Running, s.Reason, len(s.Entries))
	}
	for _, entry := range s.Entries {
		got := "nothing"
		switch {
		case entry.Dropped != nil && !entry.Arrived:
			got = fmt.Sprintf("%s %d", entry.Dropped.Component, entry.Dropped.Rule)
		case entry.Arrived && entry.NoRules:
			got = "arrived noRules"
		case entry.Arrived:
			got = "arrived"
		}
		if got != want[entry.Line] || entry.Source == "" || entry.Differs {
			t.Errorf("%q: %s, source %q, differs %t", entry.Line, got, entry.Source, entry.Differs)
		}
		if entry.Source != "" {
			if rules := e.lineRules(entry.ID); len(rules) == 0 || rules[0].Rule != 0 {
				t.Errorf("%q: rules %+v", entry.Line, rules)
			}
		}
	}
}
