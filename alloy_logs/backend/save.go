package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"maps"
	"mime"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

const (
	maxContent = 512 << 10
	// The content of all files of one save.
	maxTotal = 2 * maxContent
	// JSON escaping makes the body longer than the content.
	maxBody     = 6*maxTotal + 4<<10
	keepBackups = 10
	backupTime  = "20060102T150405.000000000Z"
)

// saver replaces, creates or deletes *.alloy files and block definitions of the config folder, all of them or none, and makes Alloy load them. Nothing here logs file contents or Alloy's messages
// (they may quote secrets from the files).
type saver struct {
	configDir, runningDir, backupDir string
	alloy, reloadURL                 string
	editable                         bool

	mu sync.Mutex // one save at a time
}

type saveError struct {
	status  int
	message string
}

func (e *saveError) Error() string { return e.message }

func fail(status int, format string, args ...any) error {
	return &saveError{status, fmt.Sprintf(format, args...)}
}

func hashOf(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func (s *saver) enabled() bool { return s.editable && s.runningDir != "" }

func reply(w http.ResponseWriter, status int, body map[string]string) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(body); err != nil {
		log.Print("ERROR: ", err)
	}
}

func (s *saver) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	changes, err := s.handle(w, r)
	names := make([]string, len(changes))
	for i, c := range changes {
		names[i] = c.Name
	}
	if err == nil {
		log.Printf("INFO: saved %q", names)
		reply(w, http.StatusOK, map[string]string{})
		return
	}
	status := http.StatusInternalServerError
	var se *saveError
	if errors.As(err, &se) {
		status = se.status
	}
	log.Printf("WARNING: save %q rejected with status %d", names, status)
	reply(w, status, map[string]string{"error": err.Error()})
}

func (s *saver) handle(w http.ResponseWriter, r *http.Request) ([]*change, error) {
	if !s.enabled() {
		return nil, fail(http.StatusForbidden, "editing is off: it works only when config_dir is /config")
	}
	// Requiring the type also keeps other sites from sending a save without a CORS preflight.
	if t, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || t != "application/json" {
		return nil, fail(http.StatusBadRequest, "the request must be application/json")
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBody))
	if err != nil {
		return nil, fail(http.StatusBadRequest, "cannot read the request: %v", err)
	}
	// The JSON decoder silently replaces invalid UTF-8, so it is checked on the raw body.
	if !utf8.Valid(body) {
		return nil, fail(http.StatusBadRequest, "the content is not valid UTF-8")
	}
	files, err := decodeChanges(body)
	if err == nil && len(files) == 0 {
		err = badChanges
	}
	if err != nil {
		return files, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return files, s.save(files)
}

var badChanges = fail(http.StatusBadRequest, "bad JSON: files with name and either content or delete with base are required")

// decodeChanges reads {"files": [...]}. The files of an oversized request are returned with the error, for the log.
func decodeChanges(body []byte) ([]*change, error) {
	var req struct {
		Files []*change `json:"files"`
	}
	if err := json.Unmarshal(body, &req); err != nil {
		return nil, badChanges
	}
	total, seen := 0, map[string]bool{}
	for _, c := range req.Files {
		if c == nil || !c.complete() || seen[c.Name] {
			return nil, badChanges
		}
		seen[c.Name] = true
		if c.Delete {
			continue
		}
		if len(*c.Content) > maxContent {
			return req.Files, fail(http.StatusBadRequest, "%s is larger than %d KiB", c.Name, maxContent>>10)
		}
		total += len(*c.Content)
	}
	if total > maxTotal {
		return req.Files, fail(http.StatusBadRequest, "the files are larger than %d KiB together", maxTotal>>10)
	}
	return req.Files, nil
}

func (s *saver) check(changes []*change) error {
	for _, c := range changes {
		if err := c.check(s.configDir); err != nil {
			return err
		}
	}
	return nil
}

// save follows the order of docs/tasks/04-save-backend.md; the caller holds the lock. The files are written in the order of the
// request, so a new file that others refer to comes first.
func (s *saver) save(changes []*change) error {
	if err := s.check(changes); err != nil {
		return err
	}
	staged, err := s.stage(changes)
	if err != nil {
		return err
	}
	if err := s.validate(staged); err != nil {
		return err
	}
	// Again: validate takes a while.
	if err := s.check(changes); err != nil {
		return err
	}
	for _, c := range changes {
		if c.created() {
			continue
		}
		if c.backup, err = s.backup(c.Name, c.old); err != nil {
			return fmt.Errorf("cannot back up the file: %w", err)
		}
	}
	snapshot, err := readDir(s.runningDir)
	if err != nil {
		return fmt.Errorf("cannot read the running copy: %w", err)
	}

	written := 0
	status, what := http.StatusInternalServerError, "cannot write the file"
	for _, c := range changes {
		if err = c.write(s.configDir); err != nil {
			break
		}
		written++
	}
	// A change of definitions only that leaves the running copy as it is needs no reload.
	same := onlyDefinitions(changes) && maps.EqualFunc(snapshot, staged.Files, bytes.Equal)
	running := err == nil && !same
	if running {
		what = "cannot update the running copy"
		err = replaceDir(s.runningDir, staged.Files)
	}
	if err == nil && running {
		status, what = http.StatusBadGateway, "Alloy did not reload"
		err = s.reload()
	}
	if err == nil {
		return nil
	}
	var se *saveError
	if errors.As(err, &se) {
		status = se.status
	}
	return s.rollBack(changes[:written], snapshot, running, status, fmt.Sprintf("%s: %v", what, err))
}

// rollBack restores the written files and, if it was touched, the running copy; it returns the error of the save.
func (s *saver) rollBack(written []*change, snapshot map[string][]byte, running bool, status int, cause string) error {
	var errs []error
	var backups []string
	// Backwards: the change which made the blocks folder comes last and finds it empty.
	for _, c := range slices.Backward(written) {
		errs = append(errs, c.restore(s.configDir))
		if c.backup != "" {
			backups = append(backups, c.backup)
		}
	}
	if running {
		errs = append(errs, replaceDir(s.runningDir, snapshot))
	}
	err := errors.Join(errs...)
	if err == nil && running {
		err = s.reload()
	}
	if err != nil {
		return fail(http.StatusInternalServerError, "%s; restoring the previous state also failed: %v; the old files are: %s",
			cause, err, strings.Join(backups, ", "))
	}
	return fail(status, "%s; the previous state is restored", cause)
}

func onlyDefinitions(changes []*change) bool {
	return !slices.ContainsFunc(changes, func(c *change) bool { return !definitionName(c.Name) })
}

// stage is the folder Alloy would run after the save: the config files with the changes, expanded, and the generated
// logging block.
func (s *saver) stage(changes []*change) (*Expansion, error) {
	x, err := expandChanged(s.configDir, changes)
	if err != nil {
		return nil, err
	}
	logging, err := os.ReadFile(filepath.Join(s.runningDir, generatedFile))
	if err == nil {
		x.Files[generatedFile] = logging
	} else if !errors.Is(err, fs.ErrNotExist) {
		return nil, fmt.Errorf("cannot read the running copy: %w", err)
	}
	return x, nil
}

func (s *saver) validate(x *Expansion) error {
	dir, err := os.MkdirTemp("", "alloy-validate-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	for name, data := range x.Files {
		if err := os.WriteFile(filepath.Join(dir, name), data, 0o600); err != nil {
			return err
		}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, s.alloy, "validate", dir)
	cmd.WaitDelay = 5 * time.Second
	out, err := cmd.CombinedOutput()
	var exit *exec.ExitError
	switch {
	case err == nil:
		return nil
	case ctx.Err() == nil && errors.As(err, &exit):
		message := strings.ReplaceAll(string(out), dir+string(os.PathSeparator), "")
		return fail(http.StatusUnprocessableEntity, "%s", x.sourceErrors(message))
	default:
		return fmt.Errorf("cannot run alloy validate: %w", err)
	}
}

// backup keeps a copy of the old file and drops all but the newest ones of that file.
func (s *saver) backup(name string, data []byte) (string, error) {
	if err := os.MkdirAll(s.backupDir, 0o700); err != nil {
		return "", err
	}
	// A definition is kept as blocks.<id>.stages: no config file has such a name.
	name = strings.ReplaceAll(name, "/", ".")
	path := filepath.Join(s.backupDir, name+"."+time.Now().UTC().Format(backupTime))
	if err := writeFile(path, data, 0o600); err != nil {
		return "", err
	}
	entries, err := os.ReadDir(s.backupDir)
	if err != nil {
		return "", err
	}
	var own []string
	for _, e := range entries {
		stamp, ok := strings.CutPrefix(e.Name(), name+".")
		if _, err := time.Parse(backupTime, stamp); ok && err == nil {
			own = append(own, e.Name())
		}
	}
	sort.Strings(own)
	for _, old := range own[:max(0, len(own)-keepBackups)] {
		if err := os.Remove(filepath.Join(s.backupDir, old)); err != nil {
			log.Print("ERROR: ", err)
		}
	}
	return path, nil
}

// writeFile replaces path atomically.
func writeFile(path string, data []byte, mode fs.FileMode) error {
	return place(path, data, mode, os.Rename)
}

// createFile writes a new file atomically; it fails with fs.ErrExist instead of replacing one.
func createFile(path string, data []byte, mode fs.FileMode) error {
	return place(path, data, mode, func(temp, path string) error {
		if err := os.Link(temp, path); err != nil {
			return err
		}
		if err := os.Remove(temp); err != nil {
			log.Print("ERROR: ", err)
		}
		return nil
	})
}

// place writes data to a temporary file and moves it to path. Its name does not end in .alloy, so Alloy and run.sh never pick it up.
func place(path string, data []byte, mode fs.FileMode, move func(temp, path string) error) (err error) {
	f, err := os.CreateTemp(filepath.Dir(path), "."+filepath.Base(path)+".*.tmp")
	if err != nil {
		return err
	}
	defer func() {
		if err != nil {
			f.Close()
			os.Remove(f.Name())
		}
	}()
	if _, err = f.Write(data); err != nil {
		return err
	}
	if err = f.Chmod(mode); err != nil {
		return err
	}
	if err = f.Sync(); err != nil {
		return err
	}
	if err = f.Close(); err != nil {
		return err
	}
	return move(f.Name(), path)
}

// replaceDir makes the *.alloy files of dir equal to files.
func replaceDir(dir string, files map[string][]byte) error {
	present, err := readDir(dir)
	if err != nil {
		return err
	}
	for name := range present {
		if _, ok := files[name]; !ok {
			if err := os.Remove(filepath.Join(dir, name)); err != nil {
				return err
			}
		}
	}
	for name, data := range files {
		if err := writeFile(filepath.Join(dir, name), data, 0o644); err != nil {
			return err
		}
	}
	return nil
}

func (s *saver) reload() error {
	client := http.Client{Timeout: 60 * time.Second}
	res, err := client.Post(s.reloadURL, "", nil)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusOK {
		return nil
	}
	body, _ := io.ReadAll(io.LimitReader(res.Body, 64<<10))
	return fmt.Errorf("%s: %s", res.Status, strings.TrimSpace(string(body)))
}
