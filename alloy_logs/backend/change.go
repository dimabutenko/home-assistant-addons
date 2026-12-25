package main

import (
	"errors"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

// change is one file of a save: a new version of a file, or without a base a file that must not exist yet.
type change struct {
	Name    string  `json:"name"`
	Base    string  `json:"base"`
	Content *string `json:"content"`

	// What check found and keep wrote, for the way back.
	old    []byte
	mode   fs.FileMode
	backup string
}

func (c *change) created() bool { return c.Base == "" }

func (c *change) data() []byte { return []byte(*c.Content) }

func validName(name string) bool {
	return filepath.Base(name) == name && !strings.ContainsAny(name, `/\:`) && !strings.HasPrefix(name, ".") &&
		strings.HasSuffix(name, ".alloy") && name != generatedFile
}

// check reads the file to be replaced and checks that it is still the version the edit is based on; a new file must not be there.
func (c *change) check(dir string) error {
	notFound := fail(http.StatusNotFound, "no such config file")
	if !validName(c.Name) {
		return notFound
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
	if !c.created() {
		return writeFile(path, c.data(), c.mode)
	}
	err := createFile(path, c.data(), c.mode)
	if errors.Is(err, fs.ErrExist) {
		return exists(c.Name)
	}
	return err
}

// restore takes back a write.
func (c *change) restore(dir string) error {
	path := filepath.Join(dir, c.Name)
	if c.created() {
		return os.Remove(path)
	}
	return writeFile(path, c.old, c.mode)
}
