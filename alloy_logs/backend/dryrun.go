package main

// The dry run of tasks 26-28: a temporary second Alloy loads a config built here, its results are read through its API and it is
// stopped. The live Alloy and the config folder are not touched. Nothing here logs labels, rules or Alloy's messages.

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"mime"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

const (
	// The limit of one temporary Alloy.
	dryRunTimeout = 30 * time.Second
	// A soft limit of the Go heap of the temporary Alloy.
	dryRunGoMemLimit = "256MiB"
	maxDryRunBody    = 256 << 10
	maxDryRunLog     = 64 << 10
)

// dryRunner starts one temporary Alloy at a time.
type dryRunner struct {
	alloy string
	// configDir has the definitions for a stage.use of the component (handler sets it).
	configDir string
	// memInfo is /proc/meminfo; a system without that file (Windows) has no memory check.
	memInfo   string
	minMemory uint64 // bytes of MemAvailable below which a run is refused
	timeout   time.Duration
	// goMemLimit and batch bound the memory of a temporary Alloy: batch is the number of stage prefixes in one.
	goMemLimit string
	batch      int

	mu sync.Mutex // held while a dry run is in progress

	// The job of the sample dry run (dryrun_sample.go).
	sampleAlloyTimeout, sampleIdle, sampleKeep time.Duration
	jobMu                                      sync.Mutex
	job                                        *sampleJob
	last                                       *sampleJob // the last finished one
}

func newDryRunner(alloy string, minMemoryMiB uint64) *dryRunner {
	return &dryRunner{alloy: alloy, memInfo: "/proc/meminfo", minMemory: minMemoryMiB << 20, timeout: dryRunTimeout,
		goMemLimit: dryRunGoMemLimit, batch: dryRunBatch,
		sampleAlloyTimeout: sampleRunTimeout, sampleIdle: sampleIdle, sampleKeep: sampleKeep}
}

type runStats struct {
	// PeakRSS of the temporary Alloy in bytes; 0: the system does not tell.
	PeakRSS    uint64 `json:"peakRss"`
	DurationMs int64  `json:"durationMs"`
}

// kibLine returns the value of a `Name:  123 kB` line of a /proc file, in bytes.
func kibLine(data []byte, name string) (uint64, bool) {
	for _, line := range strings.Split(string(data), "\n") {
		if rest, ok := strings.CutPrefix(line, name+":"); ok {
			fields := strings.Fields(rest)
			if len(fields) == 0 {
				return 0, false
			}
			n, err := strconv.ParseUint(fields[0], 10, 64)
			return n << 10, err == nil
		}
	}
	return 0, false
}

func (d *dryRunner) checkMemory() error {
	data, err := os.ReadFile(d.memInfo)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	available, ok := kibLine(data, "MemAvailable")
	if err != nil || !ok {
		return fail(http.StatusServiceUnavailable, "not run: the free memory cannot be read")
	}
	if available < d.minMemory {
		return fail(http.StatusServiceUnavailable, "not run: %d MiB of memory are available, a dry run needs %d MiB",
			available>>20, d.minMemory>>20)
	}
	return nil
}

// The environment of the temporary Alloy: what the config files may read and what a process needs. Not the tokens of the add-on,
// which a rule could copy into a label.
func dryRunEnv(goMemLimit string) []string {
	env := []string{"GOMEMLIMIT=" + goMemLimit}
	for _, name := range []string{"PATH", "HOME", "HOSTNAME", "TMPDIR", "TEMP", "TMP", "SystemRoot", "LOKI_URL", "JOURNAL_PATH"} {
		if value, ok := os.LookupEnv(name); ok {
			env = append(env, name+"="+value)
		}
	}
	return env
}

func freeAddress() (string, error) {
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return "", err
	}
	defer l.Close()
	return l.Addr().String(), nil
}

// tail keeps the last maxDryRunLog bytes written to it.
type tail struct{ data []byte }

func (t *tail) Write(p []byte) (int, error) {
	t.data = append(t.data, p...)
	if over := len(t.data) - maxDryRunLog; over > 0 {
		t.data = t.data[over:]
	}
	return len(p), nil
}

var alloyError = regexp.MustCompile(`(?m)^Error: (?:.*\.alloy:\d+:\d+: )?(.*?)\r?$`)

// loadProblem is the first message of Alloy about a config it cannot load.
func loadProblem(stderr []byte) string {
	if m := alloyError.FindSubmatch(stderr); m != nil {
		return string(m[1])
	}
	return "it wrote no message"
}

// tempAlloy is what the reader of a run gets.
type tempAlloy struct {
	ctx    context.Context // ends at the time limit of the run
	client *http.Client
	base   string // the URL of its API
	get    func(path string) ([]byte, error)
}

// lock allows one dry run at a time.
func (d *dryRunner) lock() error {
	if !d.mu.TryLock() {
		return fail(http.StatusConflict, "another dry run is in progress")
	}
	return nil
}

// run starts Alloy with the config, waits until it has loaded it, calls read and stops it.
func (d *dryRunner) run(ctx context.Context, config string, read func(*tempAlloy) error) (runStats, error) {
	if err := d.lock(); err != nil {
		return runStats{}, err
	}
	defer d.mu.Unlock()
	return d.start(ctx, d.timeout, config, read)
}

// start is run for a caller that holds the lock.
func (d *dryRunner) start(ctx context.Context, timeout time.Duration, config string, read func(*tempAlloy) error) (runStats, error) {
	var stats runStats
	if err := d.checkMemory(); err != nil {
		return stats, err
	}
	dir, err := os.MkdirTemp("", "alloy-dryrun-")
	if err != nil {
		return stats, err
	}
	defer os.RemoveAll(dir)
	file := filepath.Join(dir, "config.alloy")
	if err := os.WriteFile(file, []byte(config), 0o600); err != nil {
		return stats, err
	}
	address, err := freeAddress()
	if err != nil {
		return stats, err
	}

	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	var stderr tail
	cmd := exec.CommandContext(ctx, d.alloy, "run", "--server.http.listen-addr="+address,
		"--storage.path="+filepath.Join(dir, "data"), "--disable-reporting", file)
	cmd.Dir, cmd.Env, cmd.Stderr = dir, dryRunEnv(d.goMemLimit), &stderr
	cmd.WaitDelay = 2 * time.Second
	dieWithParent(cmd)
	// The signal of dieWithParent follows the thread that started the process.
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()

	started := time.Now()
	if err := cmd.Start(); err != nil {
		return stats, fmt.Errorf("cannot start Alloy: %w", err)
	}
	proc := "/proc/" + strconv.Itoa(cmd.Process.Pid)
	// The first process the kernel kills when memory runs out. Linux only, elsewhere the file is not there.
	_ = os.WriteFile(proc+"/oom_score_adj", []byte("1000"), 0)
	done := make(chan struct{})
	go func() {
		_ = cmd.Wait()
		close(done)
	}()
	stop := func() {
		_ = cmd.Process.Kill()
		<-done
	}
	defer stop()

	client := &http.Client{Transport: &http.Transport{DisableKeepAlives: true}}
	get := func(path string) ([]byte, error) {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://"+address+path, nil)
		if err != nil {
			return nil, err
		}
		res, err := client.Do(req)
		if err != nil {
			return nil, err
		}
		defer res.Body.Close()
		if res.StatusCode != http.StatusOK {
			return nil, fmt.Errorf("HTTP %d of %s", res.StatusCode, path)
		}
		return io.ReadAll(res.Body)
	}
	timedOut := func() error {
		return fail(http.StatusGatewayTimeout, "Alloy did not answer in %s and was stopped", timeout)
	}
	for {
		if _, err := get("/-/ready"); err == nil {
			break
		}
		select {
		case <-ctx.Done():
			return stats, timedOut()
		case <-done:
			if ctx.Err() != nil {
				return stats, timedOut()
			}
			return stats, fail(http.StatusUnprocessableEntity, "Alloy stopped: %s", loadProblem(stderr.data))
		case <-time.After(100 * time.Millisecond):
		}
	}
	err = read(&tempAlloy{ctx: ctx, client: client, base: "http://" + address, get: get})
	if status, e := os.ReadFile(proc + "/status"); e == nil {
		stats.PeakRSS, _ = kibLine(status, "VmHWM")
	}
	stats.DurationMs = time.Since(started).Milliseconds()
	if err != nil && ctx.Err() != nil {
		return stats, timedOut()
	}
	return stats, err
}

// readRequest reads a small JSON request of a dry run.
func readRequest(w http.ResponseWriter, r *http.Request, into any) error {
	return readRequestOf(w, r, maxDryRunBody, into)
}

func readRequestOf(w http.ResponseWriter, r *http.Request, limit int64, into any) error {
	// Requiring the type also keeps other sites from starting a run without a CORS preflight.
	if t, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || t != "application/json" {
		return fail(http.StatusBadRequest, "the request must be application/json")
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, limit))
	if err != nil {
		return fail(http.StatusBadRequest, "cannot read the request: %v", err)
	}
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.DisallowUnknownFields()
	if !utf8.Valid(body) || dec.Decode(into) != nil {
		return fail(http.StatusBadRequest, "bad JSON")
	}
	return nil
}

func replyError(w http.ResponseWriter, err error) {
	status := http.StatusInternalServerError
	var se *saveError
	if errors.As(err, &se) {
		status = se.status
	}
	log.Printf("WARNING: dry run failed with status %d", status)
	reply(w, status, map[string]string{"error": err.Error()})
}
