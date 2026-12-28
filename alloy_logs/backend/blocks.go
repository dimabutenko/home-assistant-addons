package main

// Reusable blocks in the API (ARCHITECTURE.md): the definitions of the page, the expansion with pending changes, and the
// way from a line of the expansion back to the file it was written in.

import (
	"encoding/json"
	"errors"
	"io"
	"log"
	"mime"
	"net/http"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/grafana/alloy/syntax/parser"
)

// Block is one definition in the response of GET /api/pipeline; Name is `blocks/<id>.stages`.
type Block struct {
	Name   string   `json:"name"`
	Hash   string   `json:"hash"`
	Source string   `json:"source"`
	Title  string   `json:"title"`
	Params []Param  `json:"params"`
	Slots  []string `json:"slots"`
	// Stages are positions in Source; a stage.slot is one of them.
	Stages []Stage `json:"stages"`
	Error  string  `json:"error,omitempty"`
}

// Param is a declared parameter. A switch stands in `// if:` lines only.
type Param struct {
	Name     string `json:"name"`
	Label    string `json:"label"`
	Required bool   `json:"required"`
	Switch   bool   `json:"switch"`
}

func parseBlocks(blocks map[string][]byte) []Block {
	names := make([]string, 0, len(blocks))
	for name := range blocks {
		names = append(names, name)
	}
	sort.Strings(names)
	out := make([]Block, 0, len(names))
	for _, name := range names {
		data := blocks[name]
		b := Block{Name: blocksDir + "/" + name, Params: []Param{}, Slots: []string{}, Stages: []Stage{}}
		if data == nil {
			b.Error = b.Name + " is a symlink"
			out = append(out, b)
			continue
		}
		b.Source, b.Hash = string(data), hashOf(data)
		if tree, err := parser.ParseFile(b.Name, data); err == nil {
			b.Stages = newSource(data, tree).stages(tree.Body)
		}
		d, err := parseDefinition(strings.TrimSuffix(name, blockExt), data)
		if err != nil {
			b.Error = err.Error()
			out = append(out, b)
			continue
		}
		b.Title = d.title
		required := map[string]bool{}
		for _, p := range d.required {
			required[p] = true
		}
		for _, p := range d.order {
			b.Params = append(b.Params, Param{Name: p, Label: d.params[p], Required: required[p], Switch: d.switches[p]})
		}
		for slot := range d.slots {
			b.Slots = append(b.Slots, slot)
		}
		sort.Strings(b.Slots)
		out = append(out, b)
	}
	return out
}

// expandChanged is the expansion of the config folder as it would be with the changes.
func expandChanged(configDir string, changes []*change) (*Expansion, error) {
	files, err := readDir(configDir)
	if err != nil {
		return nil, fail(http.StatusInternalServerError, "cannot read the config folder: %v", err)
	}
	blocks, err := readBlocks(configDir)
	if err != nil {
		return nil, fail(http.StatusInternalServerError, "cannot read the config folder: %v", err)
	}
	for _, c := range changes {
		set, name := files, c.Name
		if definitionName(name) {
			set, name = blocks, strings.TrimPrefix(name, blocksDir+"/")
		}
		if c.Delete {
			delete(set, name)
		} else {
			set[name] = c.data()
		}
	}
	// The logging block is the add-on's own.
	delete(files, generatedFile)
	x, err := expand(files, blocks)
	if err != nil {
		return nil, fail(http.StatusUnprocessableEntity, "%v", err)
	}
	return x, nil
}

// staleFiles: the running copy is not the expansion of the files.
func staleFiles(config, blocks, running map[string][]byte) bool {
	x, err := expand(config, blocks)
	return err != nil || isStale(x.Files, running)
}

// source tells where a line of an expanded file was written; use is the stage.use it comes from, nil outside of one.
func (x *Expansion) source(file string, line int) (from Source, use *Source) {
	shift := 0
	for _, p := range x.places[file] {
		if line < p.outLine {
			break
		}
		if line > p.outEndLine {
			shift = p.outEndLine - p.endLine
			continue
		}
		// The innermost stage: the last one in the order of the text which holds the line.
		from, use = Source{file, p.line}, &Source{file, p.line}
		for _, o := range x.Stages[file] {
			if o.Use != nil && o.Use.Line == p.line && o.Line <= line && line <= o.EndLine {
				from = Source{o.From.File, o.From.Line + line - o.Line}
			}
		}
		return from, use
	}
	return Source{file, line - shift}, nil
}

var (
	diagnostic  = regexp.MustCompile(`^(.*?)([^\s:/\\]+\.alloy):(\d+):(\d+): (.*)$`)
	snippetLine = regexp.MustCompile(`^\s*\d*\s*\|`)
)

// sourceErrors makes the messages of `alloy validate` name the files and lines as written. The quoted text of a moved
// message is dropped: its numbers are those of the expansion.
func (x *Expansion) sourceErrors(message string) string {
	var out []string
	moved := false
	for _, line := range strings.Split(message, "\n") {
		m := diagnostic.FindStringSubmatch(line)
		if m == nil {
			if moved && (strings.TrimSpace(line) == "" || snippetLine.MatchString(line)) {
				continue
			}
			moved = false
			out = append(out, line)
			continue
		}
		n, _ := strconv.Atoi(m[3])
		from, use := x.source(m[2], n)
		moved = use != nil || from.Line != n
		if !moved {
			out = append(out, line)
			continue
		}
		text := m[1] + from.File + ":" + strconv.Itoa(from.Line) + ": " + strings.TrimRight(m[5], "\r")
		if use != nil && *use != from {
			text += " (used in " + use.File + ":" + strconv.Itoa(use.Line) + ")"
		}
		out = append(out, text, "")
	}
	return strings.Join(out, "\n")
}

// expandComponent expands the stage.use of one component of the page, for a dry run.
func (d *dryRunner) expandComponent(src string) (string, error) {
	if !strings.Contains(src, useStage) {
		return src, nil
	}
	blocks, err := readBlocks(d.configDir)
	if err != nil {
		return "", fail(http.StatusInternalServerError, "cannot read the config folder: %v", err)
	}
	const name = "component.alloy"
	x, err := expand(map[string][]byte{name: []byte(src)}, blocks)
	if err != nil {
		return "", fail(http.StatusBadRequest, "%v", err)
	}
	return string(x.Files[name]), nil
}

// serveBlock is POST /api/block: a definition of the request as GET /api/pipeline lists it; nothing is read or written.
func serveBlock(w http.ResponseWriter, r *http.Request) {
	block, err := func() (*Block, error) {
		changes, err := readChanges(w, r)
		if err != nil {
			return nil, err
		}
		if len(changes) != 1 || !definitionName(changes[0].Name) || !validName(changes[0].Name) || changes[0].Delete {
			return nil, fail(http.StatusBadRequest, "the request must hold one definition")
		}
		name := strings.TrimPrefix(changes[0].Name, blocksDir+"/")
		return &parseBlocks(map[string][]byte{name: changes[0].data()})[0], nil
	}()
	replyJSON(w, block, err)
}

// readChanges is the body of a save, as the requests which write nothing take it.
func readChanges(w http.ResponseWriter, r *http.Request) ([]*change, error) {
	if t, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || t != "application/json" {
		return nil, fail(http.StatusBadRequest, "the request must be application/json")
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBody))
	if err != nil {
		return nil, fail(http.StatusBadRequest, "cannot read the request: %v", err)
	}
	if !utf8.Valid(body) {
		return nil, fail(http.StatusBadRequest, "the content is not valid UTF-8")
	}
	return decodeChanges(body)
}

func replyJSON(w http.ResponseWriter, body any, err error) {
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
	if err := json.NewEncoder(w).Encode(body); err != nil {
		log.Print("ERROR: ", err)
	}
}

// serveExpand is POST /api/expand: the expansion with the changes of the request, as for a save; nothing is written.
func serveExpand(configDir string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		body, err := func() (map[string]any, error) {
			changes, err := readChanges(w, r)
			if err != nil {
				return nil, err
			}
			for _, c := range changes {
				if !validName(c.Name) {
					return nil, fail(http.StatusNotFound, "no such config file")
				}
			}
			x, err := expandChanged(configDir, changes)
			if err != nil {
				return nil, err
			}
			files := map[string]string{}
			for name, data := range x.Files {
				files[name] = string(data)
			}
			return map[string]any{"files": files, "stages": x.Stages}, nil
		}()
		replyJSON(w, body, err)
	}
}
