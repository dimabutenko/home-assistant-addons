# vikunja handoff

## Status (2026-12-22)
Design and the spec of task 01 written. Nothing built, run or verified. No `config.yaml` yet.

## Completed artifacts
- `CLAUDE.md`, `ARCHITECTURE.md`, `docs/tasks/00-index.md`, `docs/tasks/01-spike-subpath.md`.

## Decisions
- Variant B (user, 2026-12-22): automatic sign-in through ingress instead of Vikunja's own login screen. Exception to "no own auth" is not needed, the login is hidden.
- Own image build from the upstream tag (frontend base is build-time only) + nginx with `sub_filter` on `X-Ingress-Path`.
- Research sources: https://vikunja.io/docs/running-vikunja-in-a-subdirectory/ , https://vikunja.io/docs/config-options/ , https://github.com/go-vikunja/vikunja/releases (v2.9.1 latest on 2026-12-22; read by a subagent, partly summary-derived).

## Blockers / open questions
- Is Docker available on this PC? (not checked)
- Risks listed in `ARCHITECTURE.md`.

## Context judgment
Next task is a different kind of work (build and browser spike), heavy output expected: start a new chat.

## Prompt for next session
```
Work in e:\src\home-assistant-addons\vikunja. Read CLAUDE.md, ARCHITECTURE.md, HANDOFF.md, then implement docs/tasks/01-spike-subpath.md. When done update 00-index.md, ARCHITECTURE.md (findings, go/no-go), HANDOFF.md, write the spec of task 02 (new-task skill), commit with explicit paths, do not push.
```
