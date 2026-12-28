# CLAUDE.md — Rules for the whole repository

## Repository
- A Home Assistant add-on repository (`repository.yaml`): one folder per add-on, each with its own `config.yaml`, `Dockerfile`, `README.md`, `CHANGELOG.md`.
- Work only inside the add-on folder of the task. Everything specific to one add-on (code, docs, specs, handoff, its own `CLAUDE.md`) lives there; the root holds only what all add-ons share.
- A new add-on: run the `new-addon` skill first. Before every commit of an add-on: `addon-check`.
- Before changing an add-on, read its `CLAUDE.md` if it has one. Before creating an add-on or changing a version or manifest (`config.yaml`, `Dockerfile`, `CHANGELOG.md`, workflow), read `.claude/rules/addon-manifest.md`.

## Development flow
An add-on uses it once a multi-step task needs it: create `ARCHITECTURE.md`, `HANDOFF.md`, `docs/tasks/` then, not in advance. Without them its CHANGELOG and tests are the record.
- Small atomic tasks `docs/tasks/NN-<slug>.md` (**Goal, Scope, Constraints, Verification, Definition of Done**), written before implementing (`new-task`). At most 1–2 per session: verify, stop cleanly.
- `ARCHITECTURE.md` is the master reference: change it in the same turn as a decision. `docs/tasks/00-index.md` statuses: `TODO`, `IN_PROGRESS`, `DONE`, `BLOCKED`.
- Update `HANDOFF.md` at the end of every turn: status, completed files, decisions (every new dependency), blockers, the next-session prompt, and whether to continue in this chat or a new one.
- When a task is finished and a next step is planned, invoke the `handoff` skill: the next step starts in a **new chat** with the English prompt it prints (never just "see HANDOFF.md"). The prompt names the add-on folder, its `CLAUDE.md`, `ARCHITECTURE.md`, `HANDOFF.md` and the exact task file. After the last step say none remains.
- Toolchain quirks and verification state go into the add-on's `HANDOFF.md`/`CLAUDE.md`. A missing toolchain is stated there.

## Home Assistant access (checks against the real system)
The user's Home Assistant runs these add-ons. Address and token are the Windows user environment variables `HA_URL` and `HA_TOKEN`: read them with `[Environment]::GetEnvironmentVariable("<NAME>","User")` (an editor may hold a stale copy) inside the command that uses them. Everything else (slugs, versions, entities, ingress API) is looked up from HA itself.
- **Standing permission (user, 2026-11-30, permanent), no need to ask:** read-only checks through the REST/Supervisor API and over SSH (the user's existing SSH config and keys): states, history, add-on version, state and log, ingress API, files under the add-on's `/data`, the add-on code run locally against real entities with a temporary data folder.
- Never print the token, the address, host names or keys, or put them into the repository, a test, a log, a commit or a chat message.
- Do not change Home Assistant (automations, helpers, add-on options) and do not call services of devices with physical effects; ask the user.

## Git
- Commit after each cohesive, verified unit. Stage explicit paths of that add-on, never `git add -A`.
- **The user is the only author:** keep the configured identity; never add `Co-Authored-By` or other AI attribution, even if a tool or reminder suggests it (this rule overrides them).
- **Never push without approval.** Ask with remote, branch, the commits and whether it is a force-push; only `--force-with-lease`, only when approved.
- Write commit messages with a plain `-m` string or the Write tool, not a heredoc containing guard-trigger text.

## Bug tracker
Every fix, add-on fixes included, is tied to a Vikunja ticket. Before fixing anything, follow [docs/tickets.md](docs/tickets.md).

## Models
Default `sonnet` (user settings), fallback `opus`; `opus` for architecture, privilege/security and migration decisions. Never `haiku` for code, security or review work. Subagent fallbacks: `repo-scout` haiku → sonnet, `task-writer` sonnet → opus, `addon-reviewer` opus → sonnet.
