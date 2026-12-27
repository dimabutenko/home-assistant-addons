# 69 — Release 0.32.0: the debugger page

**Goal:** release tasks 65-68 (recorder, view B, view A, breakpoint) and check them on HA. The last task of spec 64.

## Scope
- Before the version commit: the user looks at the page, run locally with the patched Alloy and made-up lines. Their
  remarks are fixed (each in its own commit; a larger one gets its own task first) or listed here as open.
- `config.yaml`: version 0.32.0.
- `CHANGELOG.md`, `## 0.32.0`, in the user's terms: the debugger page of a `loki.process` (record on a button, pick lines,
  step through the stages forward and back, **Flow** and **Stepper**, the breakpoint, where it is opened from); it needs
  `live_debugging`.
- `DOCS.md`:
  - a section "Debugger": how to open it, the controls, how a line ends (`dropped` is concluded from silence, Alloy does not
    report it), the breakpoint (the log flow is not paused);
  - its limits: one recording at a time, 8 MiB, 30 minutes, a reload of the stages ends it, memory only (lost on an add-on
    restart), no pasted or older journal lines;
  - lines are shown as they enter the stages, so also before masking; nothing is written to disk or to the log;
  - line 3: the Alloy build is `v1.23.0+alloylogs.2` (still says `.1`).
- `README.md`: one sentence on the debugger.

## Constraints
- `.claude/rules/addon-manifest.md`. No change of the patches, `release.env`, the `Dockerfile`, `nginx.conf`, the options or
  the privileges. No new dependency.
- Real lines never get into the repository, a test, a log or a chat message.
- No push without the user's approval.

## Verification
Before the version commit, on Windows:
- `addon-check`; `python tests/test_addon.py`; `go vet ./... && go test ./...`; `go test -race` for the debugger tests;
  `npm test && npm run build`.
- `66-check`, `67-check` and `68-check`, all with the final code (66 and 67 were not run after task 68; 66 includes the
  reload while recording). `run.sh` may exit 0 on a failure: read the output.

Release:
- Fetch, merge `alloy_logs/task31` into an up-to-date `main` (merge commit, as before), repeat `test_addon.py` there.
- Ask to push `main` (and the task branch), with the list of commits. The user updates the add-on; HA builds the image,
  which is not built on the PC (no Docker).

After the update, read-only on HA:
- 0.32.0 started, no errors in its log, components healthy, `alloy_build_info` says `v1.23.0+alloylogs.2`, 0 dropped
  entries; through ingress the debugger page loads with the CSP header and `GET pipeline/api/debug/recording` answers.
- Recording: **the user presses Record**, on `loki.process.journal`, for a few minutes, then **Stop**. Written down as
  numbers only:
  - lines recorded, `incomplete` and lost messages;
  - add-on CPU and memory before, during and after; `process_start_time_seconds` unchanged;
  - lines shown as `dropped` against the increase of Alloy's dropped-lines metrics over the same time, if the metrics
    allow the comparison;
  - no recorded line in the add-on log.
- The user's view of the page on the real lines, on a PC and, if they try it, on a phone.

Not covered: what is not tried above is written as not checked (touch, a real phone, the 30-minute end, long load).

## Definition of Done
- [x] The user has seen the page; remarks done or listed (2026-12-27: "ok", no remarks).
- [x] Checks pass, version commit made, the push asked for (pushed 2026-12-27: `main` 1316ab7).
- [x] 0.32.0 runs on HA, the HA checks are written here.
- [x] `00-index.md` (64 and 69 `DONE`), the Definition of Done of spec 64 and `HANDOFF.md` updated.

## Result before the push (2026-12-27, Windows)
- Passed: `addon-check`, `test_addon.py`, `go vet`, `go test`, `go test -race` (debugger tests), `npm test` (177 passed,
  2 skipped), `npm run build`, `66-check`, `67-check`, `68-check` (light and dark, no CSP violation).
- Not run: the image build, arm64. `addon-check`'s `reference.md` still names `ui/` for the page; it is `web/`.

## HA checks (2026-12-27, read-only; the user pressed Record and Stop)
- 0.32.0 started, 11 of 11 components healthy, `v1.23.0+alloylogs.2`, Alloy not restarted during the checks, 0 dropped
  entries of `loki.write`. The log has 21 nginx upstream errors, all older than this start.
- The page answers through ingress with the CSP and the style nonce.
- Recording of `loki.process.journal`, about 12 minutes, ended by the user: 292606 step messages, 0 lost, no gaps. The 8 MiB
  held about 6400 lines, about 8.5 minutes at that time (bursts of dropped lines, about 1400 messages a minute when
  measured).
- CPU of the add-on: at most 1.05 % while recording, 0.13-0.16 % after Stop. Memory: 140-152 MiB while recording, 139 MiB
  after. Not measured before Record (the recording was already running).
- `dropped` against Alloy's counters, lines begun after a baseline until Stop (137 lines): stage 5.1: 5 on the page, 2
  more `incomplete` at it, counter +7. Stage 5.3: 19 and 16 `incomplete`, counter +41 (read some 10 s or more after
  Stop). No drop at 7.1 in that window.
- So a burst just before Stop is listed as `incomplete`, not `dropped`: a line silent for under 5 s at Stop is not
  called dropped. As specified; 23 of the 137 lines here.
- Of 449 recorded lines of 30 characters or more (Alloy's and nginx's own left out), none is in the add-on log.
- Not checked: touch, a real phone, a reload while recording on HA, the 30-minute end. The user gave no remarks on the
  page with real lines.
