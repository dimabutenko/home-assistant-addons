# 31 — Own Alloy build: live debugging for every source

**Goal (decided by the user, 2026-12-25):** the stock live debugging of `loki.source.journal` and `loki.source.api` shows
each entry with its labels before and after `relabel_rules`, as `loki.source.syslog` already does. Until upstream has it,
the add-on runs its own build of Alloy and the patch is carried to every new Alloy version.

## Facts (read in Alloy v1.23.0)
- Of the loki sources only syslog has it: `internal/component/loki/source/syslog/livedebugging.go` is the pattern
  (`[IN]`, message, `Mapped`, `Original`), with a test beside it.
- journal: `source/journal/tailer.go`, around `relabel.ProcessBuilder`; all `__journal_*` labels are there before it.
  Show the dropped entries too. Built only with `linux && cgo && promtail_journal_enabled`.
- push: `source/api/routes.go`, `lokiRoute.Logs`, around `relabel.ProcessBuilder` (`Original`: the labels of the client
  and the fixed ones); `api.go` builds `source.LogsConfig`, shared code, so keep the change inside `source/api`. Check
  what `plainTextRoute` does.
- The upstream `Dockerfile` builds with `grafana/alloy-build-image`, the UI first, then `make alloy` with
  `GO_TAGS="netgo embedalloyui promtail_journal_enabled"`.

## Decided on approval (2026-12-25)
- arm64 only: the HA host is aarch64. The add-on drops `amd64` from `arch` in stage 2.
- The `Dockerfile` pins the sha256 of the binary, not only `SHA256SUMS` of the release.
- Stage 1: patches and workflow, on branch `alloy_logs/task31`, then `main` (publishes the release). Stage 2: `Dockerfile`,
  `config.yaml`, version, CHANGELOG, DOCS, tests.

## Scope
- `alloy_logs/alloy-patches/*.patch` against the pinned tag, with tests.
- A workflow: clone the tag, apply the patches (fail when one does not apply), run the tests of the touched packages,
  build linux arm64, publish the binaries with `SHA256SUMS` as a release of this repository (it is public).
- The add-on `Dockerfile` downloads that release instead of the official one and checks the checksum; the version says it
  is patched. The image of the add-on is still built on the host.
- Out: the upstream issue and PR (planned by the user once the patch works on HA; open only when asked), any change of the configs or pages.

## Constraints
- No push, release or tag without approval; the workflow runs only after a push.
- Do not change Home Assistant. `05-journal-raw.alloy` was removed and stays removed unless the user asks.

## Verification
The push source: tests and a local build on Windows if the toolchain allows it. The journal source compiles and is tested
only on Linux (CI). The debug streams of the three sources are read on HA after the update.

## Definition of Done
- [ ] Patches apply and their tests pass in CI; binaries published.
- [ ] Add-on version and CHANGELOG updated; `ARCHITECTURE.md`, `DOCS.md`, `HANDOFF.md`, `00-index.md` updated.
- [ ] Live debugging of journal, syslog and push seen on HA.
