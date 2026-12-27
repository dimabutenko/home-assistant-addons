# 76 — Release 0.33.0: the path of a line

**Goal:** the add-on on HA runs the debugger with the path (`70-debug-path.md`).

## Scope
`Dockerfile` (patch level 3 and its sha256), `config.yaml` 0.33.0, `CHANGELOG.md`, `DOCS.md`.

## Constraints
`.claude/rules/addon-manifest.md`. No push without the user's approval.

## Verification
`addon-check`, `test_addon.py`, `go vet`, `go test`, `npm test`, `npm run build`, the checks of 74 and 75; the downloaded
release asset matches the digest of GitHub. Not run on the PC: the image build, arm64.
After the update, read-only on HA except Record and Stop which the user presses: `alloylogs.3`, components healthy, a
recording of `loki.process.journal`: share of lines with `source not seen`, `not arrived` and `differs`, lines dropped by
rules against Alloy's counters, CPU and memory of the add-on before, during and after; no recorded line in its log.

## Results (2026-12-27)
- Patch level 3; the downloaded asset has the digest of GitHub (`2fff6303...d4621`) and reports `alloylogs.3`.
- Passed on Windows: `test_addon.py`, `go vet`, `go test`, `npm test` (187 pass, 2 skipped), `npm run build`, `74-check`
  and `75-check` (patched Alloy of task 71).
- Not run on the PC: the image build, arm64.

## HA checks (2026-12-27, read-only; Record pressed by the user, Stop sent by the check at the user's request)
- 0.33.0 started, `v1.23.0+alloylogs.3` on arm64, 11 of 11 components healthy, 0 dropped entries of `loki.write`, Alloy
  not restarted during the checks. The page answers through ingress with the CSP. The log has 21 nginx upstream errors,
  all older than this start.
- Recording of `loki.process.journal`, 5 minutes: 60 lines, 3733 messages, 0 lost, no source errors. 59 went out, 1 was
  `incomplete` (held before `stage.multiline` 0.1 s before Stop). `source not seen` 0, `not arrived` 0, `differs` 0,
  dropped by a source rule 0.
- Dropped lines against Alloy's counters: **not compared on the journal**. Until 299 s the journal source counted 58
  lines and `audit_bpf` 0, the recording agrees (59 lines). A burst of 36 lines with 8 `audit_bpf` drops fell in the
  sample from 299 to 310 s; Stop was at 301.6 s and the recording has 1 line of that sample, so the burst most likely
  came after Stop. The host journal could not be read to prove it (401).
- A first, short recording of `loki.process.syslog` (about 30 s, 4 lines): 3 out, 1 dropped at stage 4.1, one dropped
  line in Alloy's counter for the same time. `source not seen` 0, `differs` 0.
- CPU of the add-on (avg / max): before 0.13 / 0.29 %, while recording 0.18 / 1.18 %, after 0.13 / 0.22 %. Memory:
  79-83 MiB before, 78-82 MiB while recording, 77-83 MiB after.
- Of 54 recorded journal lines of 30 characters or more (Alloy's and nginx's own left out), none is in the add-on log.
- Not checked: a line dropped by a relabel rule on HA, the `api` source, a busy journal (task 69 measured about 1400
  messages a minute, now the traffic was far lower), a reload while recording, eviction from the 16 MiB.

## Definition of Done
- [x] Checks pass, version commit made, the push asked for (pushed: `main` 56845bf).
- [x] 0.33.0 runs on HA, the HA checks written here.
- [x] `00-index.md`, spec 70 and `HANDOFF.md` updated.
