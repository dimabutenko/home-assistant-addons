# 01 — Backend: parse the pipeline
**Goal:** JSON of components, references and nested stages from `*.alloy`, with exact source ranges and comments.
**Scope:** `backend/`.
**Constraints:** read-only, localhost only, official Alloy syntax parser.
**Verification:** `go vet ./... && go test ./...`; with `ALLOY_CONFIG_DIR` set also on the real files.
**Definition of Done:** ranges checked (LF and CRLF, nesting); a broken file does not hide the others.
