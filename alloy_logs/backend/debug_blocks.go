package main

// What the debugger shows of the reusable blocks. Its steps, positions and breakpoint are those of the expanded stages;
// this says which of them came from a place of a block, and where each one is in the file as written.

import (
	"net/http"
	"strconv"
	"strings"
)

// debugBlock is one place of a block: a run of sibling stages.
type debugBlock struct {
	// At is the position of the first stage of the run, Stages how many siblings it has.
	At     string `json:"at"`
	Stages int    `json:"stages"`
	Title  string `json:"title"`
	// Comment is the one above the stage.use.
	Comment string `json:"comment,omitempty"`
}

type blockView struct {
	Blocks []debugBlock `json:"blocks,omitempty"`
	// Edit has, by the position of an expanded stage, the position to open in the file as written, where the two differ:
	// the place for a stage of a definition, the stage itself otherwise. A slot counts as a level.
	Edit map[string]string `json:"edit,omitempty"`
}

// viewBlocks is empty for a component without blocks. config is the files as written, x their expansion.
func viewBlocks(config, blocks map[string][]byte, x *Expansion, id string) (view blockView) {
	name, written, ok := processIn(config, id)
	expanded, found := findProcess(x.Files, id)
	if !ok || !found || len(x.Stages[name]) == 0 {
		return view
	}

	positions := map[int]string{}
	uses := map[int]Stage{}
	var index func([]Stage, string)
	index = func(stages []Stage, parent string) {
		for i, s := range stages {
			path := parent + strconv.Itoa(i+1)
			positions[s.Line] = path
			index(s.Stages, path+".")
			if s.Type == "use" {
				uses[s.Line] = s
				for j, slot := range s.Slots {
					index(slot.Stages, path+"."+strconv.Itoa(j+1)+".")
				}
			}
		}
	}
	index(written.Stages, "")

	origins := map[int]Origin{}
	for _, o := range x.Stages[name] {
		origins[o.Line] = o
	}
	titles := map[string]string{}
	title := func(block string) string {
		if t, ok := titles[block]; ok {
			return t
		}
		titles[block] = block
		if d, err := parseDefinition(block, blocks[block+blockExt]); err == nil && d.title != "" {
			titles[block] = d.title
		}
		return titles[block]
	}

	var walk func(stages []Stage, parent string, inside bool)
	walk = func(stages []Stage, parent string, inside bool) {
		place := 0 // the line of the stage.use of the run
		for i, s := range stages {
			path := parent + strconv.Itoa(i+1)
			o := origins[s.Line]
			// A stage of a definition opens the place, one written in the file (also in a slot) itself.
			line := o.From.Line
			if o.Use != nil && o.From.File != name {
				line = o.Use.Line
			}
			if to := positions[line]; to != "" && to != path {
				if view.Edit == nil {
					view.Edit = map[string]string{}
				}
				view.Edit[path] = to
			}
			switch {
			case inside:
			case o.Use == nil:
				place = 0
			case o.Use.Line == place:
				view.Blocks[len(view.Blocks)-1].Stages++
			default:
				place = o.Use.Line
				use := uses[place]
				view.Blocks = append(view.Blocks, debugBlock{
					At: path, Stages: 1, Title: title(use.Label), Comment: strings.Join(strings.Fields(use.Comment), " "),
				})
			}
			n := len(view.Blocks)
			walk(s.Stages, path+".", inside || o.Use != nil)
			// The blocks inside a match which is not one do not end its run.
			if o.Use == nil && len(view.Blocks) > n {
				place = 0
			}
		}
	}
	walk(expanded.Stages, "", false)
	return view
}

// processIn is findProcess with the name of the file.
func processIn(files map[string][]byte, id string) (string, Component, bool) {
	for _, f := range parseFiles(files) {
		for _, c := range f.Components {
			if c.ID == id && c.Name == "loki.process" {
				return f.Name, c, true
			}
		}
	}
	return "", Component{}, false
}

// folderView expands the config folder as it is now.
func folderView(configDir, id string) (*Expansion, blockView, error) {
	config, err := readDir(configDir)
	if err != nil {
		return nil, blockView{}, fail(http.StatusInternalServerError, "cannot read the config folder")
	}
	blocks, err := readBlocks(configDir)
	if err != nil {
		return nil, blockView{}, fail(http.StatusInternalServerError, "cannot read the config folder")
	}
	delete(config, generatedFile)
	x, err := expand(config, blocks)
	if err != nil {
		return nil, blockView{}, fail(http.StatusUnprocessableEntity, "%v", err)
	}
	return x, viewBlocks(config, blocks, x, id), nil
}

// serveStages is GET /api/debug/stages: what a recording of the component would have, before one.
func (rec *recorder) serveStages(w http.ResponseWriter, r *http.Request) {
	id := r.URL.Query().Get("component")
	x, view, err := folderView(rec.configDir, id)
	var stages []Stage
	if err == nil {
		if component, ok := findProcess(x.Files, id); ok {
			stages = component.Stages
		} else {
			err = fail(http.StatusNotFound, "no such loki.process")
		}
	}
	replyJSON(w, struct {
		Stages []Stage `json:"stages"`
		blockView
	}{stages, view}, err)
}
