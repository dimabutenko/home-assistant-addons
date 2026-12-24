package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"mime"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

const (
	maxContent = 512 << 10
	// JSON escaping makes the body longer than the content.
	maxBody     = 6*maxContent + 4<<10
	keepBackups = 10
	backupTime  = "20060102T150405.000000000Z"
)

// saver replaces one *.alloy file of the config folder and makes Alloy load it. Nothing here logs file contents or Alloy's messages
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
		log.Print(err)
	}
}

func (s *saver) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	name, hash, err := s.handle(w, r)
	if err == nil {
		log.Printf("saved %s", name)
		reply(w, http.StatusOK, map[string]string{"hash": hash})
		return
	}
	status := http.StatusInternalServerError
	var se *saveError
	if errors.As(err, &se) {
		status = se.status
	}
	log.Printf("save %q rejected with status %d", name, status)
	reply(w, status, map[string]string{"error": err.Error()})
}

func (s *saver) handle(w http.ResponseWriter, r *http.Request) (name, hash string, err error) {
	if !s.enabled() {
		return "", "", fail(http.StatusForbidden, "editing is off: it works only when config_dir is /homeassistant/alloy")
	}
	// Requiring the type also keeps other sites from sending a save without a CORS preflight.
	if t, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || t != "application/json" {
		return "", "", fail(http.StatusBadRequest, "the request must be application/json")
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBody))
	if err != nil {
		return "", "", fail(http.StatusBadRequest, "cannot read the request: %v", err)
	}
	// The JSON decoder silently replaces invalid UTF-8, so it is checked on the raw body.
	if !utf8.Valid(body) {
		return "", "", fail(http.StatusBadRequest, "the content is not valid UTF-8")
	}
	var req struct {
		Name    string  `json:"name"`
		Base    string  `json:"base"`
		Content *string `json:"content"`
	}
	if err := json.Unmarshal(body, &req); err != nil || req.Content == nil {
		return "", "", fail(http.StatusBadRequest, "bad JSON: name, base and content are required")
	}
	if len(*req.Content) > maxContent {
		return req.Name, "", fail(http.StatusBadRequest, "the content is larger than %d KiB", maxContent>>10)
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	hash, err = s.save(req.Name, req.Base, []byte(*req.Content))
	return req.Name, hash, err
}

// current reads the file to be replaced and checks that it is still the version the edit is based on.
func (s *saver) current(name, base string) ([]byte, fs.FileMode, error) {
	notFound := fail(http.StatusNotFound, "no such config file")
	if filepath.Base(name) != name || strings.ContainsAny(name, `/\:`) || strings.HasPrefix(name, ".") ||
		!strings.HasSuffix(name, ".alloy") || name == generatedFile {
		return nil, 0, notFound
	}
	path := filepath.Join(s.configDir, name)
	info, err := os.Lstat(path)
	if errors.Is(err, fs.ErrNotExist) || (err == nil && !info.Mode().IsRegular()) {
		return nil, 0, notFound
	}
	if err != nil {
		return nil, 0, err
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, 0, err
	}
	if hashOf(data) != base {
		return nil, 0, fail(http.StatusConflict, "the file changed since it was loaded, reload the page")
	}
	return data, info.Mode().Perm(), nil
}

// save follows the order of docs/tasks/04-save-backend.md; the caller holds the lock.
func (s *saver) save(name, base string, content []byte) (string, error) {
	if _, _, err := s.current(name, base); err != nil {
		return "", err
	}
	staged, err := s.stage(name, content)
	if err != nil {
		return "", err
	}
	if err := s.validate(staged); err != nil {
		return "", err
	}
	old, mode, err := s.current(name, base)
	if err != nil {
		return "", err
	}
	backup, err := s.backup(name, old)
	if err != nil {
		return "", fmt.Errorf("cannot back up the file: %w", err)
	}
	snapshot, err := readDir(s.runningDir)
	if err != nil {
		return "", fmt.Errorf("cannot read the running copy: %w", err)
	}
	path := filepath.Join(s.configDir, name)
	if err := writeFile(path, content, mode); err != nil {
		return "", fmt.Errorf("cannot write the file: %w", err)
	}

	status, what := http.StatusInternalServerError, "cannot update the running copy"
	err = replaceDir(s.runningDir, staged)
	if err == nil {
		status, what = http.StatusBadGateway, "Alloy did not reload"
		err = s.reload()
	}
	if err == nil {
		return hashOf(content), nil
	}
	restoreErr := errors.Join(writeFile(path, old, mode), replaceDir(s.runningDir, snapshot))
	if restoreErr == nil {
		restoreErr = s.reload()
	}
	if restoreErr != nil {
		return "", fail(http.StatusInternalServerError, "%s: %v; restoring the previous state also failed: %v; the old file is in %s",
			what, err, restoreErr, backup)
	}
	return "", fail(status, "%s, the previous state is restored: %v", what, err)
}

// stage is the folder Alloy would run after the save: the config files with the edited one, and the generated logging block.
func (s *saver) stage(name string, content []byte) (map[string][]byte, error) {
	files, err := readDir(s.configDir)
	if err != nil {
		return nil, fmt.Errorf("cannot read the config folder: %w", err)
	}
	for n := range files {
		if strings.HasPrefix(n, ".") { // run.sh (`*.alloy`) does not copy these
			delete(files, n)
		}
	}
	files[name] = content
	delete(files, generatedFile)
	logging, err := os.ReadFile(filepath.Join(s.runningDir, generatedFile))
	if err == nil {
		files[generatedFile] = logging
	} else if !errors.Is(err, fs.ErrNotExist) {
		return nil, fmt.Errorf("cannot read the running copy: %w", err)
	}
	return files, nil
}

func (s *saver) validate(files map[string][]byte) error {
	dir, err := os.MkdirTemp("", "alloy-validate-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	for name, data := range files {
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
		return fail(http.StatusUnprocessableEntity, "%s", strings.ReplaceAll(string(out), dir+string(os.PathSeparator), ""))
	default:
		return fmt.Errorf("cannot run alloy validate: %w", err)
	}
}

// backup keeps a copy of the old file and drops all but the newest ones of that file.
func (s *saver) backup(name string, data []byte) (string, error) {
	if err := os.MkdirAll(s.backupDir, 0o700); err != nil {
		return "", err
	}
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
			log.Print(err)
		}
	}
	return path, nil
}

// writeFile replaces path atomically. The temporary name does not end in .alloy, so Alloy and run.sh never pick it up.
func writeFile(path string, data []byte, mode fs.FileMode) (err error) {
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
	return os.Rename(f.Name(), path)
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
