package main

import (
	"errors"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

// change is one file of a save: a new version of a file, a file to delete, or without a base a file that must not exist yet.
type change struct {
	Name    string  `json:"name"`
	Base    string  `json:"base"`
	Content *string `json:"content"`
	// Delete is explicit: a missing content alone never removes a file.
	Delete bool `json:"delete"`

	// What check found and keep wrote, for the way back.
	old    []byte
	mode   fs.FileMode
	backup string
	// madeDir: write made the blocks folder.
	madeDir bool
}

func (c *change) created() bool { return c.Base == "" }

// complete: either a content, or a deletion of a version that the edit knows.
func (c *change) complete() bool {
	if c.Delete {
		return c.Content == nil && !c.created()
	}
	return c.Content != nil
}

func (c *change) data() []byte { return []byte(*c.Content) }

// definitionName: `blocks/<id>.stages`, the only name with a separator that is taken.
func definitionName(name string) bool {
	rest, inDir := strings.CutPrefix(name, blocksDir+"/")
	id, stages := strings.CutSuffix(rest, blockExt)
	return inDir && stages && blockID.MatchString(id)
}

func validName(name string) bool {
	if definitionName(name) {
		return true
	}
	return filepath.Base(name) == name && !strings.ContainsAny(name, `/\:`) && !strings.HasPrefix(name, ".") &&
		strings.HasSuffix(name, ".alloy") && name != generatedFile
}

// check reads the file to be replaced and checks that it is still the version the edit is based on; a new file must not be there.
func (c *change) check(dir string) error {
	notFound := fail(http.StatusNotFound, "no such config file")
	if !validName(c.Name) {
		return notFound
	}
	if definitionName(c.Name) {
		folder, err := os.Lstat(filepath.Join(dir, blocksDir))
		if err != nil && !errors.Is(err, fs.ErrNotExist) {
			return err
		}
		if err == nil && !folder.IsDir() {
			return fail(http.StatusConflict, "%s is not a folder", blocksDir)
		}
	}
	path := filepath.Join(dir, c.Name)
	info, err := os.Lstat(path)
	missing := errors.Is(err, fs.ErrNotExist)
	if err != nil && !missing {
		return err
	}
	if c.created() {
		if !missing {
			return exists(c.Name)
		}
		c.mode = 0o644
		return nil
	}
	if missing || !info.Mode().IsRegular() {
		return notFound
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	if hashOf(data) != c.Base {
		return fail(http.StatusConflict, "%s changed since it was loaded, reload the page", c.Name)
	}
	c.old, c.mode = data, info.Mode().Perm()
	return nil
}

func exists(name string) error {
	return fail(http.StatusConflict, "%s already exists, reload the page", name)
}

func (c *change) write(dir string) error {
	path := filepath.Join(dir, c.Name)
	switch {
	case c.Delete:
		return os.Remove(path)
	case !c.created():
		return writeFile(path, c.data(), c.mode)
	}
	if definitionName(c.Name) {
		err := os.Mkdir(filepath.Dir(path), 0o755)
		if err != nil && !errors.Is(err, fs.ErrExist) {
			return err
		}
		c.madeDir = err == nil
	}
	err := createFile(path, c.data(), c.mode)
	if errors.Is(err, fs.ErrExist) {
		return exists(c.Name)
	}
	return err
}

// restore takes back a write or a deletion.
func (c *change) restore(dir string) error {
	path := filepath.Join(dir, c.Name)
	if c.created() {
		err := os.Remove(path)
		if err == nil && c.madeDir {
			err = os.Remove(filepath.Dir(path))
		}
		return err
	}
	return writeFile(path, c.old, c.mode)
}
