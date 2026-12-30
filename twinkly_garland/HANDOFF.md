# Handoff 2026-12-28: task 34 (1.6.9, time limits) pushed

- State: `245c056` (pushed to `main`) from branch `twinkly_garland/start-timing` (worktree `home-assistant-addons-twinkly`). All
  `tests/test_*.py` and `edge_cases.py` pass (Windows, Python 3.13). Docker image not built, not run on Home Assistant.
  Installed: 1.6.8. Tasks 33 and 34 `IN_PROGRESS`. Ticket #297 `## Resolution` is up to date.
- Decisions: own urllib3 connection class in `app/device.py` (to log the port of a failed connect); no new dependency
  (`requests` and `urllib3` come with xled).
- Findings: the add-on container has `tcp_syn_retries` 6, `tcp_syn_linear_timeouts` 4: about 131 s of unanswered SYNs,
  which fits the 132-134 s. A garland delays a connection from a source port closed under 2 s before by 3-7 s.
- SSH to the HA host works while the SSH add-on runs; `sudo -n docker exec app_896c87a1_twinkly_garland` works.
- Next: the user's ok to update the add-on; about a day later read the add-on log (`slow start`,
  `slow ping`, `no connection from port`), finish tasks 33 and 34 and the ticket. Not asked yet: router / Wi-Fi logs in
  Loki for the minutes of the hangs; a packet capture on the host (needs its own ok).
- Context: a new chat for the check after the update.

# Handoff 2026-12-28: ticket #297, cause found with 1.6.8; fix proposed, not approved, not written

- State: 1.6.8 (`2b2a455`) is pushed and installed (12-27 21:40 UTC). Task 33 stays `IN_PROGRESS`.
- Measured (add-on log, 12-27 22:40 to 12-28 21:45 local): 12 `slow start` (43-131 s, all `device lock`), 39 `slow ping`
  (all 132-134 s, Balcony 22, ChrismasTree 17), HA timeouts 12-28 17:32, 19:02, 21:42. The dumps show the ping thread in
  `live._ping_loop` -> xled 0.7.0 -> requests -> `sock.connect()` while it holds `device.lock_for(host)`.
- Unknown: why the garland leaves a connection unanswered. Likely only: Linux gives up after its SYN retries (~133 s).
- The ping sensors never showed it: `ping_ms` is updated only after a successful poll.
- Proposed fix (1.6.9): default timeout (3 s connect, 10 s read) for every device call, as an `HTTPAdapter` mounted on
  `ci.session` in `device.connect()`. xled sends its login with `response.connection.send` (no timeout), so a wrapper
  of `session.request` is not enough. To check: whether `ControlInterface(host)` / `hw_address` does HTTP outside that
  session. Side effect: "the device does not answer" (40 errors) then takes about 2 minutes of hangs, not 10 s.
- Log without Loki (port 3100 refused connections on 12-28, not examined): HA `GET /api/hassio/addons/
  896c87a1_twinkly_garland/logs?lines=100000&verbose` with `HA_URL` / `HA_TOKEN`.
- Ticket: `## Resolution` has the cause (checked 12-28). A comment with the figures failed: HTTP 401 on
  `/api/v2/tasks/297/comments` with `VIKUNJA_TOKEN`, while reading and patching the task worked. The task's
  "Fix" text is to be updated after the release; closing the ticket needs approval.
- Approvals: none open. The fix, a push and the add-on update each need the user's ok.
- Context: a new chat.

### Prompt for the next session
```
Repository: E:\src\home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian, in plain words.
The main checkout is on another task's branch: work in a temporary git worktree of the local branch
twinkly_garland/start-timing (origin/main 2b2a455 plus a local handoff commit).
Read first: CLAUDE.md, docs/tickets.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section),
twinkly_garland/docs/tasks/33-slow-start-log.md, Vikunja ticket #297 (## Resolution). There is no ARCHITECTURE.md.
Next: propose the 1.6.9 fix (HTTP timeouts for device calls, see HANDOFF) and wait for my ok before changing
anything. Push and add-on update need separate approval. Record results in ticket #297.
```

# Handoff 2026-12-27: task 33 (1.6.8, log of a slow start) written and tested locally, not pushed

- Ticket #297: starting a live effect sometimes blocks 20-140 s on one garland (70 of 791 scheduled switches,
  12-15..12-27); CPU as usual, so it waits. Cause unknown; 1.6.8 only logs it (`app/timing.py`).
- Branch `twinkly_garland/start-timing`. All `tests/test_*.py` and `edge_cases.py` pass (Windows, Python 3.13).
- Not run: the Docker image build, Home Assistant. Push and add-on update need the user's ok each.
- After the update, about a day later: Loki `{service_name="twinkly-garland"} |~ "slow start|still running|slow ping"`
  (the stack dump is one line per entry), then fix, and update the Resolution of the ticket.
- Noticed: the `twinkly_garland` row of `addon-check/reference.md` names tests that do not exist.
- Context: a new chat.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian, in plain words.
Read first: the repository CLAUDE.md, docs/tickets.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top
section), docs/tasks/33-slow-start-log.md and Vikunja ticket #297. There is no ARCHITECTURE.md.
Do task 33: check what is pushed and installed, read the slow-start lines in Loki, find the cause, propose a fix.
No change, push or update without my explicit ok.
```

# Handoff 2026-12-14: task 06 has no code left, waiting for the user's look

- Parts A and B are in 0.50.0 / 0.51.0. Re-checked on the current code (1.6.6, uncommitted): all `tests/test_*.py` and
  `edge_cases.py` pass; the 35 ready effects drawn on a 600-LED test tree (`renders/ready/now_*.png`); the 12 sensor
  entities exist in Home Assistant (which ran 1.6.4). No code changed.
- On the test tree "Golden ratio" lights one edge only: the tree's spiral cancels the golden-ratio clocks; with the LED
  order shuffled the sparks are all over. To be seen on the real tree.
- Open, the user's look (list in `renders/ready/CHECK.ru.md`): the effects and the look-alike pairs, a moved centre,
  "Try on", the panel of random variants. 06 stays `IN_PROGRESS`.
- Open question: the even base of part A hides the arms of "Galaxy" and the curtain of "Northern lights" (still so on
  the new pictures); put a dim wave under the pattern, as in part B?
- Still waiting from 32: commit and push of 1.6.6.
- Context: a new chat after the user's look.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian, in plain words.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section),
docs/tasks/06-ready-effects.md and renders/ready/CHECK.ru.md. There is no ARCHITECTURE.md. Check `git status`.
Task 06: ask me what I saw on the tree and apply the changes. No commit or push without my explicit ok.
```

# Handoff 2026-12-14: task 32 written and run locally (1.6.6), not committed; next is 06

- Spec 32, "Done in 1.6.6": the first load is the Library only, hashed files are cached for good.
- With it the performance scan (26-32) is done. Task 06 (ready effects) is next by the index.
- After the push and the update: a look at every page through ingress and on a phone; the frame rate of the editor's
  preview (spec 31) is still to be measured there.
- Not run: 1.6.5 and 1.6.6 on Home Assistant, ingress, a phone, the Docker image build.
- `renders/jumps/`, `renders/ready/`, `renders/light/` stay untracked.
- Context: a new chat for 06.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian, in plain words.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section) and
docs/tasks/06-ready-effects.md. There is no ARCHITECTURE.md. Check `git status`. Do task 06.
No commit or push without my explicit ok.
```

# Handoff 2026-12-14: task 31 written and run locally (1.6.5), committed and pushed; next is 32

- Spec 31, "Done in 1.6.5": the editor preview is one stream of frames at the `live_fps` of the garland.
- After the push and the update: measure the preview's frame rate through ingress (at home and away) and write it into
  spec 31; check the add-on stops and updates with the editor open.
- Not run: 1.6.5 on Home Assistant, ingress, a phone, the Docker image build.
- `renders/jumps/`, `renders/ready/`, `renders/light/` stay untracked.
- Context: a new chat for 32.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian, in plain words.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section) and
docs/tasks/32-first-load.md. There is no ARCHITECTURE.md. Check `git status`. Do task 32.
No commit or push without my explicit ok.
```

# Handoff 2026-12-14: 1.6.4 is on Home Assistant and measured; next is 31

- Pushed; the add-on runs 1.6.4. Times through ingress are in specs 26, 29 and 30.
- Not checked: the page in a browser and on a phone after the update (the user's look), the add-on log.
- The user is fully satisfied with the speed (2026-12-14): no further work on the pictures of the variants.
- `renders/jumps/`, `renders/ready/`, `renders/light/` stay untracked.
- Context: a new chat for 31 (the prompt below).

# Handoff 2026-12-14: task 30 written and run locally (1.6.4), committed, not pushed; next is 31

- Spec 30, "Done in 1.6.4": variants are computed about twice as fast on the dev PC. 1.6.3 (task 29) is committed, not
  pushed either.
- After the push and the update: besides the checks of 29 (below), time `POST api/wizard/variations` through ingress
  (1.6.0 took 3.4 to 6.8 s) and write it into spec 30; if still slow, show tiles as they come.
- Not run: 1.6.2 to 1.6.4 on Home Assistant, ingress, a phone.
- `renders/jumps/`, `renders/ready/`, `renders/light/` stay untracked.
- Context: a new chat for 31.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian, in plain words.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section) and the
spec of task 31 in docs/tasks/ (see 00-index.md). There is no ARCHITECTURE.md. Check `git status`. Do task 31.
No commit or push without my explicit ok.
```

# Handoff 2026-12-14: task 29 written and run locally (1.6.3), not committed; next is 30

- Spec 29, "Done in 1.6.3": thumbnails are computed ahead (`app/ahead.py`); measured on the dev PC only.
- After the push and the update: check `compute_ms` and fps of a playing garland in the status while the log says
  thumbnails are computed, and time the thumbnails through ingress (write into specs 29 and 26).
- Not run: 1.6.2 and 1.6.3 on Home Assistant, ingress, a phone.
- `renders/jumps/`, `renders/ready/`, `renders/light/` stay untracked.
- Context: a new chat for 30.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian, in plain words.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section) and
docs/tasks/30-faster-variations.md. There is no ARCHITECTURE.md. Check `git status`. Do task 30.
No commit or push without my explicit ok.
```

# Handoff 2026-12-14: task 28 DONE (1.6.2, committed); next is 29

- Spec 28, "Done in 1.6.2": thumbnails are sent packed, nothing is thinned. The user accepted the look.
- 1.6.1 and 1.6.2 are pushed, the image of 1.6.2 is built. On 2026-12-14 Home Assistant still ran 1.6.0.
- After the push and the update: time the thumbnails through ingress and write it into spec 26.
- Not run: 1.6.2 on Home Assistant, ingress, a phone.
- `renders/jumps/`, `renders/ready/`, `renders/light/` stay untracked.
- Context: a new chat for 29.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian, in plain words.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section) and
docs/tasks/29-clip-precompute.md. There is no ARCHITECTURE.md. Check `git status`. Do task 29.
No commit or push without my explicit ok.
```

# Handoff 2026-12-14: tasks 26 and 27 done (1.6.1, committed, not pushed); next is 28

- Performance scan of 1.6.0 (the user took all 10 items): tasks 26-32 in `docs/tasks/`, in this order, before 06.
  Numbers then: 84 thumbnails 9.2 s cold, 3.1 MB on every opening; variations 3.3 s + 0.8 s; editor preview 10 fps.
- 26 and 27 are done (their specs, "Done"). Not run: the add-on on Home Assistant, ingress, a phone.
- After the push and the update: time the thumbnails through ingress and write it into spec 26.
- 28 needs the user's eyes: keep the full clips behind one switch so that it can be turned back.
- Local browser check: `uvicorn app.main:app` with `DATA_DIR` and `OPTIONS_PATH` in a temp folder and
  `hadata.all_states` stubbed (without Home Assistant, pictures of effects with sensors are not kept), Playwright
  `channel="msedge"`. Port 8765 is taken on this PC.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian, in plain words.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section) and
docs/tasks/28-light-clips.md. There is no ARCHITECTURE.md. Check `git status`. Do task 28.
No commit or push without my explicit ok.
```

# Handoff 2026-12-14: tasks 24 and 25 closed; next is 06

- 24 is DONE without the user's look (their choice): the panel is checked with task 06 (noted there).
- 25 is DONE, the user rejected the result (spec 25, "Verdict"): no Gemini feature, no more paid requests. Nothing of
  it is in the add-on; its scripts and previews are deleted.
- `renders/jumps/` and `renders/ready/` stay untracked.
- Next: 06 (with the checks of 17, 22 and 24), later, when the user says.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian, in plain words.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section) and
docs/tasks/06-ready-effects.md. There is no ARCHITECTURE.md. Check `git status`. Do task 06.
No commit or push without my explicit ok.
```

# Handoff 2026-12-14: task 24 written and run locally (1.6.0), pushed; waiting for the user's try

- Spec 24, "Done in 1.6.0": what was built, decided, run and not run. Index: 24 IN_PROGRESS.
- To do: the user updates the add-on and tries the panel
  through ingress, on a phone too, also with "Try on". Then time one request on the computer of Home Assistant
  (`POST api/wizard/variations`, task 23) and write it into spec 23. If accepted: mark 24 DONE; next is 25, then 06.
- Local run: `python -m uvicorn app.main:app` with `DATA_DIR` and `OPTIONS_PATH` in a temp folder (fake garlands with
  `layouts/<name>.json`), driven by Playwright (`channel="msedge"`). The editor is reached from the Library.
- `renders/jumps/` and `renders/ready/` stay untracked.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian, in plain words.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section),
docs/tasks/24-generator-panel.md and docs/tasks/25-gemini-trial.md. There is no ARCHITECTURE.md.
Check `git status`. Ask me how the panel of 1.6.0 works; if I accept it, mark task 24 DONE, time one variations request
on Home Assistant (spec 23) and do task 25. No commit or push without my explicit ok.
```

# Handoff 2026-12-14: task 22 closed, task 23 DONE, committed, not pushed; next is 24

- 22 is DONE without the user's look: they check try-on together with task 06 (noted there).
- Spec 23, "Done": the new generator `app/variations.py`. Version stays 1.5.0, the release (1.6.0) is task 24.
- Do not push before 24: a push builds the image and would put unreleased code under 1.5.0.
- The shooting star rewritten (user, 2026-12-14): falls from above, own angle and speed (`app/jumps.py`); the other
  jump actions stay as they are. Release it with 24 (CHANGELOG). Accepted by the user on the GIF; not seen on a garland.
- GIFs of the jump reactions, made for the user: `renders/jumps/` (untracked, like `renders/ready/`; never commit).
- Order after that: 24, 25, then 06.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian, in plain words.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section),
docs/tasks/24-generator-panel.md and the "Done" part of docs/tasks/23-generator-core.md. There is no ARCHITECTURE.md.
Check `git status` and do task 24. No commit or push without my explicit ok.
```

# Handoff 2026-12-14: task 22 written and run locally (1.5.0); waiting for the user's look

- Spec 22, "Done in 1.5.0": what was built, what was run and what not. Index: 22 IN_PROGRESS.
- "Save and play" and "Stop" of the editor removed (the user). Committed and pushed with the user's ok.
- To do: the user updates the add-on (CI builds the image) and tries "Try on" on the
  garlands through ingress, on a phone too. If accepted: mark 22 DONE; next is 23 with 24 (random variants).
- Order after that: 23, 24, 25, then 06. `renders/ready/` stays untracked.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian, in plain words.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section),
docs/tasks/22-try-on-page.md and docs/tasks/23-generator-core.md. There is no ARCHITECTURE.md.
Check `git status`. Ask me how try-on of 1.5.0 works; if I accept it, mark task 22 DONE and do task 23.
No commit or push without my explicit ok.
```

# Handoff 2026-12-14: task 21 DONE (server part of try-on), committed, not pushed; next is 22

- Spec 21, "Done": what was decided, what was run and what not. Not released: version stays 1.4.0, release in task 22.
- Next: task 22 (the editor, release 1.5.0).
- Task 20 DONE: the user accepted the smooth change on the garland (1.4.0). Order: 22, 23, 24, 25, then 06.
- `renders/ready/` stays untracked.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian, in plain words.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section),
docs/tasks/22-try-on-page.md and the "Done" part of docs/tasks/21-try-on-server.md. There is no ARCHITECTURE.md.
Check `git status` and do task 22. No commit or push without my explicit ok.
```

# Handoff 2026-12-14: tasks 21 and 22 (try-on) specified, not started

- The user asked for a try-on mode in the editor (specs 21 and 22, release 1.5.0) and for a better random generator
  (specs 23 and 24, release 1.6.0). Order: 21, 22, 23, 24, 25, then 06.
- Task 20 still waits for the user's look at 1.4.0 on the garland.
- Then task 25, a trial of Gemini through Home Assistant (`docs/tasks/25-gemini-trial.md`), before 06 (the user).
- The choice of sensors on a desktop stays as it is (the user).
- `renders/ready/` stays untracked.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian, in plain words.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section) and
docs/tasks/21-try-on-server.md. There is no ARCHITECTURE.md.
Check `git status` and do task 21. No commit or push without my explicit ok.
```

# Handoff 2026-12-14: task 19 DONE; task 20 written and run locally (1.4.0); waiting for the user's look

- Spec 20: "Done in 1.4.0" (what was run and what was not). 1.4.0 also replaces the "Create effect" window by "+" and a
  small "..." with "From a template" (spec 19, "Accepted").
- To do: commit and push on the user's ok; the user updates the add-on (CI builds the image), looks at the buttons of the
  Library and at a change of effects on the garland, and sets the time. If accepted: mark 20 DONE; next is 06 with 17 in
  it (checklist `renders/ready/CHECK.ru.md`).
- Open: offer a "copy" button for the user's own effects (no way to copy one now).
- `renders/ready/` stays untracked.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian, in plain words.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section),
docs/tasks/20-crossfade.md and docs/tasks/06-ready-effects.md. There is no ARCHITECTURE.md.
Check `git status`. Ask me how 1.4.0 works; if I accept it, mark task 20 DONE and continue with task 06.
No commit or push without my explicit ok.
```

# Handoff 2026-12-14: task 19 written and run locally (1.3.0), pushed; waiting for the user's look

- Spec 19: "Done in 1.3.0" (what was run and what was not).
- To do: commit and push on the user's ok; the user updates the add-on (CI builds the image) and looks at the page
  "Templates", the icons and "edit" of an add-on effect. If accepted: mark 19 DONE; next is 20 (`docs/tasks/20-crossfade.md`,
  crossfade, asked by the user), then 06 with 17 in it (checklist `renders/ready/CHECK.ru.md`).
- `renders/ready/` stays untracked.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian, in plain words.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section),
docs/tasks/19-templates-page-locked-effects.md and docs/tasks/20-crossfade.md. There is no ARCHITECTURE.md.
Check `git status`. Ask me how 1.3.0 works; if I accept it, mark task 19 DONE and do task 20.
No commit or push without my explicit ok.
```

# Handoff 2026-12-14: task 16 DONE (accepted); task 19 specified, not started

- The user accepted 16 and asked for changes: task 19 (`docs/tasks/19-templates-page-locked-effects.md`), next, 1.3.0.
- 17 is merged into 06 (user, 2026-12-14), done after 19: both are released (0.50.0, 0.51.0, 0.58.0) and only wait
  for the user's look on the garland (checklist `renders/ready/CHECK.ru.md`, ready effects; the centre is not in it).
- The add-on's API can be read through ingress: websocket `supervisor/api`, POST `/ingress/session`, then
  `<ingress_url>api/wizard` with the `ingress_session` cookie (Python `websockets`).
- Docs of 16, 17 into 06 and 19 are committed, not pushed. `renders/ready/` stays untracked.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian, in plain words.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section) and
docs/tasks/19-templates-page-locked-effects.md. There is no ARCHITECTURE.md.
Check `git status` and do task 19. No commit or push without my explicit ok.
```

# Handoff 2026-12-13: task 15 DONE; task 16 written and run locally (1.2.0), pushed; waiting for the user's look

- Spec 16: "Agreed when starting" and "Done in 1.2.0" (what was run and what was not).
- To do: the user updates (CI builds the image) the add-on and looks at the three
  groups of the Library and makes an effect from a template. If accepted: mark 16 DONE. Then tasks 17 and 06 are still
  IN_PROGRESS in the index: ask the user what is left of them.
- Seen: the list of "Create effect" is long (38 templates, then the effects); shorten it if it bothers.
- `renders/ready/` stays untracked.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian, in plain words.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section),
docs/tasks/16-templates.md and docs/tasks/00-index.md. There is no ARCHITECTURE.md.
Check `git status`. Ask me how the Library with templates (1.2.0) works; if I accept it, mark task 16 DONE and tell me
what is left in tasks 17 and 06. No commit or push without my explicit ok.
```

# Handoff 2026-12-13: task 14 DONE; task 15 written and run locally (1.1.0), pushed; waiting for the user's look

- Spec 15: "Agreed" and "Done in 1.1.0" (what was run and what was not), with the sorting and the peak filters asked
  for during the work.
- Seen on a 390 px screen: little room is left for the list under the filters; if it bothers, make the filters fold.
- To do: the user updates the add-on (CI builds the image) and tries the page
  "Sensors" through ingress on a computer and a phone, and checks that the area filter lists the rooms. If accepted: mark
  15 DONE; next is task 16 (`docs/tasks/16-templates.md`).
- `renders/ready/` stays untracked.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian, in plain words.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section),
docs/tasks/15-sensor-selection.md and docs/tasks/16-templates.md. There is no ARCHITECTURE.md.
Check `git status`. Ask me how the page "Sensors" (1.1.0) works; if I accept it, mark task 15 DONE and do task 16.
No commit or push without my explicit ok.
```

# Handoff 2026-12-13: task 13 DONE; task 14 written and run locally (1.0.0), not committed

- 13: accepted by the user without a real-device scan.
- 14: spec "Done in 1.0.0". The old page is gone; no API or `/data` change, no new dependencies.
- To do: the user updates (CI builds the image) the add-on and opens every page through
  ingress on a computer and a phone. If accepted: mark 14 DONE; next is task 15 (`docs/tasks/15-sensor-selection.md`).
- A broken page after the update has no old page to fall back to: fix forward or go back to 0.65.0.
- `renders/ready/` stays untracked.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section) and
docs/tasks/15-sensor-selection.md. There is no ARCHITECTURE.md.
Check `git status`. Ask me how 1.0.0 looks after the update; if I accept it, mark task 14 DONE and do task 15.
No commit or push without my explicit ok.
```

# Handoff 2026-12-13: task 13 written and run locally (0.65.0), pushed; waiting for a real scan

- Spec: "Done in 0.65.0". New: `app/static/scanrun.js`, `web/src/app/scan.ts|html|scss`; `later.ts` removed. No API
  change, no new dependencies.
- Run: `ng build`; all `tests/test_*.py` and `edge_cases.py`; local add-on with a made-up garland and camera in headless
  Edge (details in the spec).
- Not run: ingress, Docker, a real phone or camera, a garland, "tree" and "front and back" scans (two views, "Next view").
- To do: the user updates the add-on and scans from the phone through ingress
  (`next/`, tab Scan). If accepted: mark 13 DONE, do task 14.
- `renders/ready/` stays untracked.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section),
docs/tasks/13-angular-scan.md and docs/tasks/14-angular-switch.md. There is no ARCHITECTURE.md.
Check `git status`. Ask me how the real scan with 0.65.0 went; if I accept it, mark task 13 DONE and do task 14.
No commit or push without my explicit ok.
```

# Handoff 2026-12-13: task 12 DONE (accepted, 0.64.1); next is task 13 (Scan)

- The user accepted both screens; built-in palettes stay read-only (asked and declined).
- 0.64.1 (icon buttons): `ng build`, `test_web_texts.py`; not looked at in a browser. Committed and pushed with the user's ok.
- `renders/ready/` stays untracked.
- The chat with task 12 got heavy: task 13 starts in a new one.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section) and
docs/tasks/13-angular-scan.md. There is no ARCHITECTURE.md.
Check `git status` and do task 13.
No commit or push without my explicit ok.
```

# Handoff 2026-12-13: task 12 written and run locally (0.64.0), pushed; waiting for the user's look

- Spec: "Done in 0.64.0". No API change, no new dependencies. Task 18 is 8ebbbf6, pushed with this one.
- Run: `ng build`; `test_web_texts.py`, `test_ui_texts.py` (no Python change, the other tests not rerun); local add-on in
  headless Edge, three made-up garlands (a fake stream, an idle one, an offline one), no HA, 1280 en and 390 ru / en:
  both screens, new / save / rename / taken name / delete a palette, unsaved-changes question, a rename followed by the
  open effect, frames a second, shape, size, stop, "Edit this effect".
- Not run: ingress, Docker, a real phone, a garland, the back dimming slider, "back" keeping the scroll of the list.
- 0.64.1 (not committed): the two buttons of a playing garland are icons with tooltips. Run: `ng build`,
  `test_web_texts.py`; not looked at in a browser.
- `renders/ready/` stays untracked, not part of this task.
- If accepted: mark 12 DONE, do task 13. Commit and push need the user's ok.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section),
docs/tasks/12-angular-garlands-palettes.md and docs/tasks/13-angular-scan.md. There is no ARCHITECTURE.md.
Check `git status`. Ask me what I think of task 12 (0.64.0); if I accept it, mark it DONE and do task 13.
No commit or push without my explicit ok.
```

# Handoff 2026-12-13: task 18 DONE (0.63.0), not committed; next is task 12

- "Readings" is removed (`app/readings.py` deleted, both pages, texts, `DOCS.md`). `layered.drop_removed()` takes the
  layers out at start; copy `/data/wizard.json.before-0.63`. On the real add-on (0.62.1) it will delete one effect,
  "Zigbee mesh"; the user agreed.
- Run: all `tests/test_*.py` and `edge_cases.py`; `ng build`; local add-on in headless Edge with a made-up garland and a
  made-up `wizard.json` with readings layers: migration at start, old editor (Colours, Pattern, Tune, Sensors), new
  Library and editor in ru. The preview had no Home Assistant.
- Not run: ingress, Docker, a phone, a garland, the migration on the real data. After the update: check that the Library
  opens and "Zigbee mesh" is gone.
- To commit together: the task docs of spec 18 / spec 11 and this file. `renders/ready/` is untracked and not part of
  this task. Commit and push need the user's ok.
- Task 12 starts in a new chat.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section) and
docs/tasks/12-angular-garlands-palettes.md. There is no ARCHITECTURE.md.
Check `git status` (if task 18 is still uncommitted, ask me about it first) and do task 12.
No commit or push without my explicit ok.
```

# Handoff 2026-12-13: task 11 pushed as 0.62.0 (e4146ee); waiting for the user's look

- 0.62.1: the pictures of the new page no longer wait for `/api/status` (seconds with an offline garland)
  nor are the first 12 asked twice. Run: `ng build`, `test_web_texts.py`, request timing of old and new Library on a
  local add-on with 73 effects.

- Task 11 (spec: "Done in 0.62.0") is IN_PROGRESS: everything of the old wizard is in the new editor. New files
  `colours.ts`, `pattern.ts`, `sensors.ts`, `sensor-button.ts`; layer and colour operations in `store.ts`; the sensor
  panel also serves slots without a slider. No API change, no new dependencies.
- Run: `ng build`; all `tests/test_*.py` and `edge_cases.py`; the local add-on in headless Edge with made-up garlands,
  layouts and Home Assistant (REST only), 1280 en dark and 390 ru light: new effect, patterns, readings, add / move /
  remove a layer, colour steps with own colours, the three kinds of sensors, save, removal takes its sensors.
- Not run: ingress, Docker, a real phone, a garland, a real HA (no live sensor values in the preview); "blend" colours,
  palette of one layer, removing a reading, a push on a jump were not clicked through.
- If accepted: mark 11 DONE, do task 12. Commit and push need the user's ok.
- Another session works on koinsight in the same clone (its uncommitted file is in the tree): stage explicit paths, and
  before a push list `@{u}..HEAD`.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section),
docs/tasks/11-angular-editor.md and docs/tasks/12-angular-garlands-palettes.md. There is no ARCHITECTURE.md.
Check `git status`. Ask me what I think of task 11 (0.62.0); if I accept it, mark it DONE and do task 12.
No commit or push without my explicit ok.
```

# Handoff 2026-12-13: task 10 DONE (accepted at 0.61.2); next is task 11

- Task 10 is accepted. The new page: one shell with `@angular/router` (`app.*`, `routes.ts`), editor in `editor.*`.
  The user's rules for the look are in the spec of task 11.
- Not run by me for 0.61.x: ingress, Docker, a real phone, a garland; only `ng build`, `test_web_texts.py` and headless
  Edge with made-up garlands.
- Another session works on koinsight in the same clone: before a push, list `@{u}..HEAD` and tell the user.
- The chat with task 10 got heavy: task 11 starts in a new one.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian.
Read first: the repository CLAUDE.md, twinkly_garland/CLAUDE.md, twinkly_garland/HANDOFF.md (top section) and
docs/tasks/11-angular-editor.md. There is no ARCHITECTURE.md.
Check `git status` and do task 11 (split into 11a / 11b if it does not fit one session).
No commit or push without my explicit ok.
```

# Handoff (earlier) 2026-12-13: task 10, 0.61.2 pushed; waiting for the user's look in the add-on

## Task 10 (spec: "The user's look at 0.59.0", "Done in 0.60.0")
- The user: side nav, FAB for the main action, Material as far as it goes. Done in `app.*`, `library.*`; the budget
  warning in `angular.json` raised to 1.5 MB. No new dependencies, no API change.
- Run: `ng build`; `test_web_texts.py`; local add-on in headless Edge, made-up garlands, no HA: 1280, 840, 390, 360,
  both languages and themes: drawer, sections and "back" with the scroll kept, FAB and its dialog, search, sort menu,
  opening the editor. The other tests were not rerun (no Python change).
- Not run: ingress, Docker, a real phone, a garland, HA.
- Drawer items are links (`<a mat-list-item>`). Committed and pushed with the user's ok.
- 0.61.0 (committed and pushed with the user's ok, includes the fixes numbered 0.60.1): the cut label in "Rename", the value over a slider;
  the user's asks: editor FAB ("Save" only while the item differs from the saved one, `store.dirty` is now computed;
  variations and delete in a FAB menu), no header menu (`look.ts` replaces `menu.*`), language and old page at the
  bottom of the drawer. Run: `ng build`, `test_web_texts.py`, local add-on in headless Edge, 1280 and 390, ru.
  Then: one shell for all pages with `@angular/router` (hash location; `routes.ts`, `nav.ts` keeps the scroll), a new
  dependency; the sensor side panel now from 1200 px.
  Then: on a wide screen the drawer folds to icons (kept in the browser); `contain: layout` on sliders (a sideways
  scroll in the two-column editor). Run after that: `ng build`, `test_web_texts.py`, Edge 1280, 1000, 390: sections,
  back, reload in the editor, fold, no sideways scroll.
  The version rule is agreed (`CLAUDE.md` of the add-on).
- 0.61.1 (committed and pushed with the user's ok): the user's look at 0.61.0: fold button in the drawer header left of the name, one colour and
  lines like Home Assistant, divider in the header, speed dial of small FABs in the editor (`dial` in `editor.ts`).
  Run: `ng build`, `test_web_texts.py`, Edge 1280 dark and 390 light: fold, dial open / outside press / Escape,
  variations, delete asks first.
- 0.61.2 (committed and pushed with the user's ok; also the line beside the drawer): the "Save" and "Create effect" FABs are icon only, with tooltips.
- If accepted: mark 10 DONE, do task 11.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian.
Read first: the repository CLAUDE.md, twinkly_garland/HANDOFF.md (top section), docs/tasks/10-angular-library.md and
docs/tasks/11-angular-editor.md.
Check `git status`. Ask me what I think of task 10 (0.61.2); if I accept it, mark it DONE and do task 11.
No commit or push without my explicit ok.
```

# Handoff (earlier) 2026-12-13: task 10, 0.59.0 pushed (e86a90b); waiting for the user's look

## Task 10 (spec: "Done in 0.59.0")
- The user accepted task 09 (DONE). Task 17 (centre of every layer) still waits for their look.
- Done: page shell with tabs and the Library in `web/src/app/` (`app.*`, `library.*`, `nav.ts`, `menu.*`, `garland.ts`);
  the editor moved to `editor.*`; thumbnails move only on screen (`leds.ts`); entities are loaded when the editor opens;
  `tests/test_web_texts.py`; version and CHANGELOG 0.59.0. No new dependencies, no API change.
- Run: `ng build`; all `tests/test_*.py` and `edge_cases.py`; local add-on in headless Edge, made-up garlands, no HA:
  1280 (ru, dark), 390 (ru, light), 360 (en, dark): grid, only visible thumbnails move, filter, order, play (garland
  offline), next effect (nothing playing), from scratch and a copy with save, discard question, delete, back, reload on
  `#edit`, sensor panel closed on leaving. Editor seen at 390 and 1280.
- Not run: ingress, Docker, a real phone, a garland, HA; "Next effect" and "playing on" with a real stream (the
  "playing on" line only with a made-up status); Variations and the sensor test after the move.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian.
Read first: the repository CLAUDE.md, twinkly_garland/HANDOFF.md (top section), docs/tasks/10-angular-library.md and
docs/tasks/11-angular-editor.md.
Check `git status`. Ask me what I think of task 10 (0.59.0); if I accept it, mark it DONE and do task 11.
No commit or push without my explicit ok.
```

# Handoff (earlier) 2026-12-13: 0.58.0 pushed; waiting for the user's look (tasks 09 and 17)

## Centre of every layer (task 17; user: on the balcony the centre is not in the middle vertically)
- Seen on the real layout (read-only): a few LEDs hang below the rest, and ripple / pinwheel / radar defaulted to 0.4.
  A per-garland setting was tried and dropped; the user then asked for both sliders on every effect.
- Done: "Centre, across" and "Centre height" on every layer with something to move; default 0.5;
  `layered.migrate_centre` turns saved 0.4 into 0.5 once (backup `wizard.json.before-0.58`).
- Run: all `tests/test_*.py` and `edge_cases.py` (golden unchanged), a synthetic check that every such layer changes when
  moved. Not run: the UI, a sensor on the sliders, Docker, a garland, the migration on the user's real file.
- HA ran 0.56.0 on 2026-12-13.

## Task 09, eighth round (part of 0.58.0)
- User's asks: reset icon right of the "Test" slider, wheel over a slider without a click, a light theme (menu "Light or
  dark", default: as the system). The user said this is all for task 09; waiting for their look, then 09 is DONE.
- Run: `ng build`; `test_ui_texts.py`; local add-on in headless Edge 1280, ru, made-up garland, no HA: wheel, reset
  button, light theme kept after reload. Not run: phone width, ingress, Docker, a garland.
- Task 06 moved to the end of the order; do not ask about it until the user does.
- Parallel work (user asked): 10 first, then up to two of 11-13 in git worktrees; version, CHANGELOG, HANDOFF and the
  index are written at merge time.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian.
Read first: the repository CLAUDE.md, twinkly_garland/HANDOFF.md (top section) and docs/tasks/10-angular-library.md.
Check `git status`. If I accept task 09 (0.58.0), mark it DONE and do task 10. No commit or push without my explicit ok.
```

# Handoff (earlier) 2026-12-13: task 09, 0.57.0 pushed; the tree check of 06 is open

## Task 09, seventh round
- The user's asks: spec, "Sixth round". Done: the button of a bound setting is full width (name, value now, range, jump;
  `setting.ts`); friendly names everywhere (`store.ts` `entityName`); the sensor field opens a list of all entities,
  100 rows drawn and more on scroll (`sensor.ts`); `GET /api/ha/entities` got `limit` (0: all), a small addition to the API.
- Then: capital first letter for every text (`i18n.ts` `cap`, `low`); the "Test" card reworked (`sensor.html`).
- Preview background: a colour picker instead of the light / dark switch (`preview.html`, `leds.ts`, `theme.ts`).
- New task 15 (page "Sensors": only picked entities are used), after task 10; questions are in its spec.
- New task 16 (templates apart from effects), after task 10. The option "nothing of its own" is now "do nothing".
- Run: `ng build`; all `tests/test_*.py` and `edge_cases.py`; local add-on with real HA sensors (about 1500 entities),
  Edge, 1280 and 390, ru, dark: button, list, scroll, search, pick. Not run: English, light theme, a binding with a jump
  action or an attribute on the button, Docker, ingress, a real phone, a garland.
- Open: the tree (task 06, `renders/ready/CHECK.ru.md`).

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian.
Read first: the repository CLAUDE.md, twinkly_garland/HANDOFF.md (top section), docs/tasks/09-angular-prototype.md and
docs/tasks/06-ready-effects.md. There is no ARCHITECTURE.md.
Task 09: 0.57.0 is pushed. Check `git status`, ask me what I think of it and what I saw on the tree (task 06,
renders/ready/CHECK.ru.md), apply the changes. No commit or push without my explicit ok.
```

# Handoff 2026-12-13: task 09, 0.56.0 pushed; the tree check of 06 is open

## Task 09, sixth round
- The user's asks: spec, "Fifth round". Done: outline fields (`main.ts`), slider bubble and wheel (`fine.ts`), sensor as a
  bottom sheet on a phone (`sensor-screen.ts`, `app.ts` `openSheet`), palette / density / light preview background
  (`theme.ts`, `styles.scss`), preview card as wide as the garland (`leds.ts`). Default palette azure.
- Run: `ng build`; `test_ui_texts.py`; local add-on in Edge, 1280 and 390, ru, dark system theme: wheel with and without
  focus, arrow key, green palette, density -2, light preview, sheet open / close. Not run: light system theme, English,
  wall layout, other palettes by eye, Docker, ingress, a real phone, a garland.
- Committed and pushed with the user's ok.
- Seen: on a light background dim and unlit LEDs look black. Offered: show dim LEDs brighter (gamma), bigger dots.
- Still waiting: the tree (task 06, `renders/ready/CHECK.ru.md`); too early for the user.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian.
Read first: the repository CLAUDE.md, twinkly_garland/HANDOFF.md (top section), docs/tasks/09-angular-prototype.md and
docs/tasks/06-ready-effects.md. There is no ARCHITECTURE.md.
Task 09: 0.56.0 is written. Check `git status`, ask me what I think of it and what I saw on the tree (task 06,
renders/ready/CHECK.ru.md), apply the changes. No commit or push without my explicit ok.
```

# Handoff 2026-12-13: task 09, 0.55.1 pushed; the user's look at it and the tree check of 06 are open

## Task 09, fifth round
- Phone layer tabs: the user chose variant A (spec, "Fourth look"): numbers, the layer name above the settings; one
  layer or two columns keep names. Sensor title no longer repeats the name. Version and CHANGELOG 0.55.1.
- Run: `ng build`; `test_ui_texts.py`; local add-on in Edge at 360, 390, 920, 1280 (no tab arrows, the headings).
  Docker, ingress, a real phone, a garland: not run.
- Committed and pushed with the user's ok.
- Still waiting: the tree (task 06, `renders/ready/CHECK.ru.md`); the user said it is too early for it.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian.
Read first: the repository CLAUDE.md, twinkly_garland/HANDOFF.md (top section), docs/tasks/09-angular-prototype.md and
docs/tasks/06-ready-effects.md. There is no ARCHITECTURE.md.
Task 09: 0.55.1 is written. Check `git status`, ask me what I think of it and what I saw on the tree (task 06,
renders/ready/CHECK.ru.md), apply the changes. No commit or push without my explicit ok.
```

# Handoff 2026-12-13: task 09, fourth round (0.55.0); the user's look at it and the tree check of 06 are open

## Task 09, fourth round
- The user's remarks on 0.54.0: section "Third look" of the task spec. Done in `web/src/app/` (`app.html`, `app.scss`,
  `app.ts`): `mat-sidenav` replaced by a sticky `aside`, the document is the only scroll, play / stop next to the garland.
  A panel taller than the window scrolls with the page to its end, then stays (`top` set from its height).
- Run: `ng build`; all `tests/test_*.py` and `edge_cases.py`; local add-on with sensors of the real HA and made-up
  garlands and layouts, Edge, 1700x900, 1000x800, 390x800: sensor open / scroll to the end / close, phone scroll.
- **Not run:** the Docker image, ingress, the real add-on, a real phone, a garland.
- Committed and pushed with the user's ok. `renders/ready/` stays untracked.
- Waiting for: the user's look at 0.55.0; the tree (task 06, `renders/ready/CHECK.ru.md`); two old questions (the
  "Whole effect" tab behind the arrow with 3 layers on a phone, the repeated name in the sensor title).

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian.
Read first: the repository CLAUDE.md, twinkly_garland/HANDOFF.md (top section), docs/tasks/09-angular-prototype.md and
docs/tasks/06-ready-effects.md. There is no ARCHITECTURE.md.
Task 09: 0.55.0 is pushed. Ask me what I think of it,
and what I saw on the tree (task 06, renders/ready/CHECK.ru.md), apply the changes. No commit or push without my explicit ok.
```

# Handoff 2026-12-13: task 09, third round (0.54.0); the user's look at it and the tree check of 06 are open

## Task 09, third round
- The user's opinion of 0.53.0: section "Second look" of the task spec. Desktop is fine otherwise. Not answered: the
  three-layer tab arrow and the repeated name in the sensor title.
- Done in `web/src/app/`: toolbar with garland / play / stop / Save / menu (moved out of `preview.*`), the effect field on
  the page, `mat-sidenav` for the sensor from 900 px (dialog below), two columns by the width left for the page
  (>= 700 px), dividers in `setting.ts` / `styles.scss`. The page now scrolls inside the sidenav content.
- Run: `ng build`; all `tests/test_*.py` and `edge_cases.py`; local add-on with sensors of the real HA and made-up
  garlands, Edge, 1280 ru dark, 1000 en light, 390: sensor open / bind / switch / close, scroll on a phone, resize with
  the sensor open. One 404 in the console on the wide run (URL not checked).
- **Not run:** the Docker image, ingress, the real add-on, a real phone, a garland.
- Committed and pushed with the user's ok.
- Waiting for: the user's look at 0.54.0, and the tree (task 06, `renders/ready/CHECK.ru.md`, not looked at yet).

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian.
Read first: the repository CLAUDE.md, twinkly_garland/HANDOFF.md (top section), docs/tasks/09-angular-prototype.md and
docs/tasks/06-ready-effects.md. There is no ARCHITECTURE.md.
Task 09: 0.54.0 is pushed. Ask me what I think of it, and what I saw on the tree (task 06, renders/ready/CHECK.ru.md),
apply the changes. No commit or push without my explicit ok.
```

# Handoff 2026-12-13: task 09 prototype redone for a phone (0.53.0); the user's check of 06 and 09 is open

## Task 09, second round
- The user's opinion of 0.52.0 and the accepted layout: section "Layout after the user's first look" of the task spec.
- Done in `web/src/app/`: `app.html`/`app.scss` (new), `sensor-screen.ts`, `variations.ts` (new), rename dialog in
  `confirm.ts`, cards in `tune.html` / `sensor.html`, one block per setting in `setting.ts`. The API did not change.
- Run: `ng build`; all `tests/test_*.py` and `edge_cases.py`; local add-on with sensors of the real HA and made-up
  garlands, Edge, ru dark 390 px (tabs, menu, rename dialog, variations, bind / show / remove a sensor) and en light
  1280 px. Only a favicon 404.
- **Not run:** the Docker image, ingress, the real add-on, a real phone, a garland, save / play / delete.
- Seen: with 3 layers the "Whole effect" tab is behind the scroll arrow on a phone. The sensor screen title repeats the
  name when the slider is called like its layer ("Layer 1 (Stripes): Stripes").
- The user has not judged the wide screen, and has not yet said what they saw on the tree (task 06, `renders/ready/CHECK.ru.md`).

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian.
Read first: the repository CLAUDE.md, twinkly_garland/HANDOFF.md (top section), docs/tasks/09-angular-prototype.md and
docs/tasks/06-ready-effects.md. There is no ARCHITECTURE.md.
Task 09: the phone layout is redone (0.53.0, pushed). Ask me what I think of it on the phone and on a wide screen, and
what I saw on the tree (task 06, renders/ready/CHECK.ru.md), apply the changes. No commit or push without my explicit ok.
```

# Handoff 2026-12-13: task 09 prototype written (0.52.0), committed and pushed; 06 and 09 wait for the user's check

## Task 09 (the user postponed the check of 06 to the evening and said to go on)
- `web/` (new): Angular 22.3 + Angular Material 22.3 (M3, orange palette, light and dark by the system), zoneless,
  TypeScript 6.0; fonts and icons from npm (`@fontsource/roboto` 5.3.0, `material-icons` 1.13.14), no CDN. Texts and "?"
  come from `app/static/ru.js`, `help.js`, `ru-help.js` as scripts; the few new texts are in `web/src/app/i18n.ts`.
- Build: `cd web; npm ci; npx ng build` -> `app/web/` (ignored). Served at `next/` (`app/main.py`), linked from the old
  header. `Dockerfile` has a Node 24 stage on `$BUILDPLATFORM`.
- One screen: effect select, preview with placement / name / garland / other (Delete apart), the card of one layer (tabs
  for more), the sensor panel: sensor / scale as a table / reaction / on a jump / test.
- Differences from the old page: the tree mapping is a select (the toggle row broke on a phone); "Brightness · The whole
  effect" closes the layer card. Not in the prototype: colours, pattern, the event and jump-only sensors, editing own
  layer colours (the old page has them).
- Run: build; all `tests/test_*.py` and `edge_cases.py`; local add-on with sensors of the real HA and made-up garlands,
  Edge, ru dark and en light, 1280 and 390 px wide: load, variations, "?" dialog, new sensor binding, push on a jump,
  Save (temporary data). Only a favicon 404.
- **Not run:** the Docker image (no Docker here), ingress, the real add-on, a garland, "Save and play", Delete.
- Seen: a new sensor on a slider that stands at its maximum (Opacity 1) gets the scale 1 -> 1 (the old page does the
  same). Not changed.
- Next: the user looks at the prototype and accepts the look (then 10), and checks 06.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian.
Read first: the repository CLAUDE.md, twinkly_garland/HANDOFF.md (top section), docs/tasks/09-angular-prototype.md and
docs/tasks/06-ready-effects.md. There is no ARCHITECTURE.md.
Task 09 prototype is written and pushed (0.52.0). Ask me what I think of it and what I saw on the tree (task 06,
renders/ready/CHECK.ru.md), apply the changes. No commit or push without my explicit ok.
```

# Handoff 2026-12-13: task 06 part B done (0.51.0), committed and pushed, waiting for the user's check

## Task 06, part B (the user said "do all 12"; names and sensors from the list shown in chat)
- `app/ready.py`: 12 more effects (35 in total). New pattern layers "Noise" and "Logistic map" (`layered.py`), Fireworks
  setting "Rings without rockets" (`sims.py`); help / Russian texts, DOCS, CHANGELOG, version 0.51.0, test.
- Run: all `tests/test_*.py` and `edge_cases.py` pass; the 12 rendered on a 600-LED triangle and compared with the
  sketches of `render.py` (`renders/ready/effects_3.gif`, `sheet_3.png`, untracked), frame under 1 ms on average, 2 ms
  worst on the PC.
- **Not run:** a garland, the web UI, the Docker image, the real add-on, speed on the Pi.
- Committed and pushed with the user's ok; the image build and the add-on update to 0.51.0 were not checked.
- The user checks in the evening; checklist of look-alike pairs: `renders/ready/CHECK.ru.md` (untracked). Task 06 stays
  `IN_PROGRESS` until then.
- Seen on the renders: the even base of part A hides the arms of Galaxy and the curtain of Northern lights (only the hue
  changes); part B puts a dim wave under the pattern instead. Ask the user whether part A should be done the same way.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian.
Read first: the repository CLAUDE.md, twinkly_garland/HANDOFF.md (top section), docs/tasks/06-ready-effects.md and
renders/ready/CHECK.ru.md. There is no ARCHITECTURE.md.
Task 06: part B (0.51.0) is pushed. Ask me what I saw on the tree, go through
the checklist, apply the changes. No commit or push without my explicit ok.
```

# Handoff 2026-12-13: task 06 part A done (0.50.0, 23 ready effects), committed and pushed

## Task 06, part A (the user approved the list)
- `app/ready.py` (new): the 23 effects of the list in the spec, bound to sensors; `layered.seed_ready()` adds each once
  (key `ready:<slug>` in `seeded`). New settings: "Wave sources" of Ripples (`layered.py`), "Faster higher up" of Sparks
  with own clocks (`sparks.py`); help / Russian texts, DOCS, CHANGELOG, version 0.50.0, `tests/test_layered.py`.
- Run: all `tests/test_*.py` and `edge_cases.py` pass; all 23 rendered on a 600-LED triangle (`renders/ready/*.gif`,
  `sheet_*.png`, untracked, never commit); frame about 1 ms on average, 2 ms worst on the PC. The sensor entities were
  seen in Home Assistant.
- **Not run:** a garland, the web UI, the Docker image, the real add-on, speed on the Pi.
- Choices made (change on request): names are English (the Library does not translate names); "Northern lights" follows
  the temperature with its colours (two palettes), not a colour shift.
- The user has still not looked at the sparks of 0.46.0..0.48.0, the contrast over a base or the per-layer mappings of
  0.49.0 on the tree (asked at the start).
- Next: part B (the 12 effects of `renders/render.py` under other names).

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian.
Read first: the repository CLAUDE.md, twinkly_garland/HANDOFF.md (top section), twinkly_garland/docs/tasks/00-index.md
and docs/tasks/06-ready-effects.md. There is no ARCHITECTURE.md.
Do task 06 part B; first ask me how the 23 ready effects of 0.50.0 look on the tree, and show me the list of part B
with its sensors before seeding. No commit or push without my explicit ok.
```

# Handoff 2026-12-13: task 05 done (0.49.0, tree mapping per layer), committed and pushed

## Task 05
- `device.py`: `Layout.back`, `mapped(layout, mapping)`; `render_layout(dev)` gives the physical layout.
- `layered.py`: `mapping` is a layer key (`clean` takes the old effect key too), `migrate_mapping()` at start (backup
  `wizard.json.before-0.49`), `LayeredScene` takes the physical layout and maps it per layer (patterns, sims, masks).
- `main.py`, `wizard.js` ("On a tree" in every layer card of Tune), help / Russian texts, DOCS, CHANGELOG, version 0.49.0,
  `tests/test_layered.py`.
- Run: all `tests/test_*.py` and `edge_cases.py` pass; old and new code give identical frames for every kind of layer in
  all four mappings on a tree layout (with a mask and a sparks layer, no sensors); local UI run in Edge (ru desktop dark,
  en phone light: migration at start, a second layer set to "from the tip" and saved; only a favicon 404).
- **Not run:** a garland, the Docker image, the real add-on.
- Differs from "migrated effects give identical frames": the spec also puts jumps on the physical layout, and before they
  were drawn on the mapped one. Effects with a non-front mapping and a jump action look different there (in CHANGELOG).
- **Open, asked at the start, the user has not looked yet:** the sparks of 0.46.0..0.48.0 and the contrast over a base
  on the tree.
- Next: task 06 (`docs/tasks/06-ready-effects.md`) in a new chat.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian.
Read first: the repository CLAUDE.md, twinkly_garland/HANDOFF.md (top section), twinkly_garland/docs/tasks/00-index.md
and docs/tasks/06-ready-effects.md. There is no ARCHITECTURE.md.
Do task 06; first ask me how the sparks of 0.46.0..0.48.0, the contrast over a base and the per-layer mappings of 0.49.0
look on the tree. No commit or push without my explicit ok.
```

# Handoff 2026-12-13: task 04 done (0.48.0, sparks after nature), committed and pushed

## Task 04
- `app/nature.py` (new): wind in leaves, coals, drops on water, sunflower; `sparks.py` (the choices, settings gusts /
  breaths / drops, strength, lasts; speed, twinkle, cycle and "Number over time" shown for the new ones), help and Russian
  texts, DOCS, CHANGELOG, version 0.48.0, `tests/test_sparks.py`.
- Run: all `tests/test_*.py` and `edge_cases.py` pass; local UI run in Edge (ru desktop dark, en phone light: the four
  choices show their own settings, only a favicon 404); frames of a tree-shaped layout (160 LEDs) looked at as pictures;
  a frame takes about 0.1 ms, the worst one 7 ms on the PC.
- **Not run:** a garland, the Docker image, the real add-on, the new sliders with a sensor in the UI, speed on the Pi.
- Choices made (change on request): neither "Ripples" nor "Flame" was extended (not alike enough); the "Rain on water"
  simulation is alike to "drops on water" but was left as it is (the sketch has thin rings on a transparent base);
  "Colour of a spark: each its own" means the scene's own colouring; no ready effects (task 06).
- **Open, asked at the start, the user has not looked yet:** the sparks of 0.46.0 and 0.47.0 and the contrast over a base
  on the tree.
- Next: task 05 (`docs/tasks/05-mapping-per-layer.md`) in a new chat.

### Prompt for the next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian.
Read first: the repository CLAUDE.md, twinkly_garland/HANDOFF.md (top section), twinkly_garland/docs/tasks/00-index.md
and docs/tasks/05-mapping-per-layer.md. There is no ARCHITECTURE.md.
Do task 05; first ask me how the sparks of 0.46.0..0.48.0 and the contrast over a base look on the tree.
No commit or push without my explicit ok.
```

# Handoff 2026-12-13: task 03 done (0.47.0, sparks move and react), committed and pushed

## Task 03
- `app/swarm.py` (new): runners in lanes, pushing apart, colliding with a ring, chain reaction, flock; `sparks.py` (the
  new choices of "What the sparks do", settings points, speed, size, trail, catch, starts, pace), help and Russian texts,
  DOCS (README has no list of layers), CHANGELOG, version 0.47.0, `tests/test_sparks.py`.
- Run: all `tests/test_*.py` and `edge_cases.py` pass; local UI run in Edge (ru desktop, en phone: the five new choices
  show their own settings, only a favicon 404); frames of a tree-shaped layout looked at as pictures. A frame of 600
  LEDs takes under 3 ms (60 points, the worst one about 4 ms) on the PC.
- **Not run:** a garland, the Docker image, the real add-on, the sliders with a sensor in the UI, speed on the Pi.
- Choices made (change on request): `particles.py` / `sims.py` physics not reused (walls of a rectangle would take the
  points off a tree); points turn back to the nearest LED; a chain goes over the six nearest LEDs (as in the liked
  sketch) and a jump starts more chains; no ready effects (task 06).
- **Open, asked at the start, the user has not looked yet:** the sparks of 0.46.0 and the contrast over a base on the tree.

# Task 02: done (0.46.0), pushed

## Task 02
- `app/sparks.py` (new type "sparks", blend `over` by default), `layered.py` (registration, the picture of the layer below
  is passed to it), `wizard.js` (settings with `show` rules are hidden, choices first), help and Russian texts,
  DOCS, CHANGELOG, version 0.46.0, `tests/test_sparks.py`.
- Run: all `tests/test_*.py` and `edge_cases.py` pass; local UI run in Edge (ru desktop dark, en phone light: pick the
  layer, settings shown per variant, save with a sensor on a slider; only a favicon 404). A frame of 600 LEDs takes
  0.1..0.2 ms, the first one up to 15 ms.
- **Not run:** a garland, the Docker image, the real add-on.
- Choices made (change on request): "Follow the layer below" reads the pattern before its base brightness and does
  nothing under an even pattern; a jump with the action of the layer lights about 10 % more; "Share of LEDs lit" goes to
  0.6; "never side by side" fits only about a fifth of the LEDs; a ready effect "Sparks" appears once (sparks on black,
  so it also joins `random`).
- The contrast of 0.44.0 is still not checked on the tree (asked at the start of this session).

## Before: task 07 done; Angular Material move planned (09-14) after 02-06

## Tasks 07 and 08
- **07 DONE (0.45.0), committed, not pushed:** the pattern list folds after a choice (`WZ.picking`, layer ids, page only).
  Local UI run in Edge: new, picked default, reopened, added, moved and saved layer, ru desktop dark and en phone light,
  no page errors. All `tests/test_*.py` and `edge_cases.py` pass. Not run: the Docker image, the real add-on.
- **08 replaced by 09-14** (user): move the front end to Angular + Angular Material, baseline Material 3 (not
  Expressive), **after tasks 02-06**. The hand-made panel changes were not accepted and were dropped.

## Active: sparks editor (asked by the user, 2026-12-13)
- **Task 01 DONE (0.44.0), pushed, image built, installed by the user:** blend `over`, per-layer "Base brightness" (slot `<layer>.base`,
  0 = off). `compose.even`, `layered.py`, `wizard.js`, texts, README, CHANGELOG.
- Run: all `tests/test_*.py` and `edge_cases.py` pass; local UI run in Edge (both settings shown, Russian texts).
- **Not checked:** on a garland; the Docker image; a base driven by a sensor in the UI.
- Seen in the UI run: the preview draws raw LED values, so a base of 35 % looks very dark on screen (25 of 255). The
  setting assumes LEDs are linear (seen ^ 2.2), which is not verified for Twinkly. Open: the user's look at the tree;
  whether the preview should be gamma-corrected (not done, it changes every preview).
- Liked / dropped previews and the plan: `docs/tasks/00-index.md`. Preview scripts are committed, the GIFs never.
- The contrast on the tree is not checked yet (daylight); the user will look later.
- Tasks 07 (fold the pattern list) and 08 (harmonious UI, smaller "?") added at the user's request; they do not depend
  on 02-06.
- Next: task 03, in a new chat.

## Before that: 0.43.0 (performance) pushed, image built, not installed

This repository is public: no IP addresses, tokens or personal data in this file.

## 0.43.0, 2026-12-13: performance (all findings of the review, asked by the user; websocket for sensors)
- `hadata.Watcher` = websocket `subscribe_entities` in one thread, `get` never waits, `prime` waits up to 2 s when a scene
  starts. Thumbnails use a `/states` snapshot (`snapshot_source`) and a 10 min server cache (`layered.clip_cached`).
  New dependency `websockets==17.4`. In the add-on the URL is `ws://supervisor/core/websocket`.
- `static/scanlib.js` (was inside `scan.js`) + `static/scanworker.js`: `detect` / `detectHue` run in a worker.
- Gzip was dropped from the list: HA ingress already compresses (checked on the real add-on).
- Run: all `tests/test_*.py` (new `test_hadata.py`) and `edge_cases.py`; old and new tree angles and frame bytes identical
  on random input; the websocket reader against the real Home Assistant (values equal to REST, pushed changes, missing
  entity, later subscription, history); local UI run in Edge (visible-only thumbnails, editor preview, tabs, the scan
  worker gives the same result as the page on synthetic photos).
- **Not run:** the Docker image (no docker on the PC), the add-on on the Pi, so also not the Supervisor websocket URL; a
  phone; a real camera scan.
- PC copies of the data before 0.39.0: `C:\temp\tw038\` (delete when the data on the add-on is checked).

## 0.42.0, 2026-12-13: chart-like effects removed (committed and pushed with the user's ok, not installed)
- Asked by the user: "Equalizer bars", "Home spectrum" and "Signal towers" deleted on the real add-on through its API
  (50 -> 47 effects; copy before: `C:\temp\twbars\wizard.json`, PC only); the pattern "bars" and the Readings looks
  towers / bars removed from the code, with a migration (`layered.drop_removed`).
- Run: all `tests/test_*.py` and `edge_cases.py` on a copy of the last commit plus only these changes. Not run: the UI in a
  browser, the Docker image, the real add-on.

## How the texts work (0.41.0)
- Client only; the API, MQTT and the add-on stay English. `app/static/i18n.js`: `T()` (the English text is the key), `N()`
  marks a constant, `TS()` translates messages of the add-on (`RU_SERVER`, `RU_PATTERNS` in `ru.js`).
- "?" texts: `help.js` / `ru-help.js`, keys `param.<type>.<key>` or `param.<key>`. `tests/test_ui_texts.py` fails on a
  missing or left-over text.
- Effect and garland names are never translated (user). The add-on log stays English.

## Next
1. The user installs the update (image build of 0.43.0 succeeded).
2. After the update check read-only: version, `api/status` (live fps, sensor `values` with `raw` not null), `api/wizard`.
   If every `raw` is null, the websocket URL through the Supervisor is the suspect.
3. The user looks at a garland, the Library on the phone, and the Scan tab at the next real scan.

## Decisions of the user, 2026-12-13
- Library clean-up (done on the real add-on through its API, 60 → 50 effects): deleted Candy stripes, Twisted candy,
  Spiral candy, Double helix, Rising flames, Glitter, Slow stars, Rain, Twinkle, Signal stars (copies of another effect
  of the same base pattern, mostly the same one without sensors). Ready effects do not come back once deleted. A copy of
  the library before the deletion: `C:\temp\twdel\library-before-delete.json` (PC only). Group renders with the reasons:
  `E:\src\twinkly-renders\groups\index.html`.
- Sensors (rule of the user): **no sensors of the PCs** (CPU/GPU load, PC socket power): the PCs are often off. Use sensors
  that are always there and move: the Pi itself (System Monitor, `perf_*` command-line sensors), the add-ons' CPU %,
  Zigbee/Thread data and signal quality, the energy meter, the weather. 17 Library effects were rebound accordingly on the
  real add-on (`weather.forecast_home_2` → `weather.forecast_home`, the hot-water RSSI to the `esp_32_meters` one); the
  add-on's sensor picker reads all new ones. Copy before: `C:\temp\twdel\library-before-sensors.json` (PC only).
- The old formulas are deleted together with the Formulas tab.
- Round theme: remove. "Show the formula": remove.
- Rings, Spiral, Kaleidoscope, Heartbeat: ready Library effects are **updated in place**; show "as is / as it will be"
  renders first.

## Rules of the user for effects
- **No copies:** where a pattern or a Library effect already does something alike, extend it; keep the present look when new
  settings are not used.
- "Live tunnel", "Live ribbons", "House live" were dropped on purpose (not ported); the Tunnel pattern stays as it is.

## Decisions of the user, 2026-12-12
- "Next effect" button: in the header of the web UI; a new `random` pick (not the Library order); all playing garlands.

## Choices made while building 0.35.0 (not discussed; change on request)
- "Times round the tree" 0..6: at N each colour goes N times round (no seam with the wrapped mapping), "Direction" is then
  unused; for candy "Stripes" sets the climb, for colour wave "Colours across".
- Wavy stripes: the value is the sway in periods of the stripes; wobble 2 waves along the stripes, slow drift.
- Third colour: the middle of the palette. Rungs only with 2 strands, white. "6 random variations" skip the new sliders.
- "Fatter on a jump" (helix) and "brighten on a jump" (candy) need no new setting: 0.34.0 push / brighten do it.
- No new ready or saved effects were created and no sensor bound: see the open question.

## Blockers / open questions
- None.

## Choices made while building 0.34.0 (not discussed; change on request)
- Colour shift turns the hues of the layer's palette (white and black stay); pattern layers only, not particles,
  simulations or readings; "6 random variations" leave it alone.
- "Brighten": lit parts flare towards white, dark stays dark, within the effect's brightness.
- Push: "to" is the slider value at the top of the jump, it glides back in about 1-2 s. "One sensor per slider" is read
  strictly: a push needs a slider without its own sensor (or the sensor's own) and one push per slider. Loosening it is
  one condition in `layered.clean` and the list in `wzPush`.
- The event dropdown has "brighten" but no push: a sensor only for a jump does that.

## Choices made while building 0.33.0 (not discussed; change on request)
- The action is set in the sensor picker of a slider, a reading or the colours ("on a jump"); the effect's event sensor
  also offers "a ring at a random place" (its old flash stays white, unchanged).
- "Its colour": the reading's colour, else one spread over the palette of the layer / effect; own colour can be picked.
- Ring: starts at a random LED, 0.6 heights/s, lives 2 s. Flash: tints the whole garland, fades with the kick (~1.2 s).
- A sensor bound to two sliders with an action on both fires twice (each with its own colour).

## Choices made while building 0.32.0 (not discussed; change on request)
- One layer kind "Readings" with "Shown as" towers / bars / stars / waves, 1 to 8 readings, each a slider 0..1 that a
  sensor can drive (a new binding is 0 to 1; the real-unit scale is the usual one of the picker).
- Towers are ordered left to right, bars from the top down; stars and waves are placed with "across" / "height" sliders.
- Colours are spread over the palette in the order of the readings.
- No ready effect of this kind is seeded (it says nothing without sensors).

## Decisions of the user, 2026-12-12
- `random` stays and starts the live round; `live:random` is removed (the automation is updated).
- The movies already on the garlands are erased once. The Particles tab is removed.

## Choices made while building 0.31.0 (not discussed; change on request)
- A garland that the wipe or a restart left dark gets a new `random` round.
- A plain turn on with no live effect saved leaves the garland off.
- Unsaved edits survive leaving the editor: "Continue editing" in the Library.
- `api/play` answers 404 to any effect name other than `random` / `live:<name>`.

## Earlier decisions (agreed with the user; newer sections win)
- An effect = up to 4 layers (pattern, particles, simulations, readings), blend and masks as in `app/compose.py`. No
  arbitrary Python written in the add-on.
- Editor tabs Colours -> Pattern -> Tune -> Sensors.
- Tree: preview on the real scanned layout, mapping choice (front / from the tip / cone / wrapped). The first real tree
  scan had errors, a re-scan may be needed.
- Sensor picker: one scale in real units, "follow the last 30 minutes", chart with jump marks, reaction, jump
  sensitivity; no channels (removed in 0.40.0 at the user's request).
- UI mockups: a private design canvas of the user (link not kept in the repository).

## Choices made while building before 0.31.0 (change on request)
- Colours belong to the effect; a layer may override them. A jump action is one per effect. Mask edges have no sensor.
- Default jump sensitivity of a new binding is 0.25.

## Environment notes
- The PC has Python 3.13 with the add-on packages and Playwright (Edge channel).
- Local end-to-end run: temporary `DATA_DIR` and `OPTIONS_PATH` with devices on an unreachable host, LED layouts as
  `DATA_DIR/layouts/<name>.json`, real sensors via `TWINKLY_HA_BASE` / `TWINKLY_HA_TOKEN` taken from the user environment
  variables `HA_URL` / `HA_TOKEN` (never print the token), then `uvicorn app.main:app`; wait for the port before driving
  it. Temporary files go to `C:\temp\<task>`.
- Add-on version and state from this PC: `update.twinkly_garland_update`; details through the Supervisor websocket command
  `supervisor/api` and an ingress session (`api/status`, `api/wizard`). The add-on log is not readable that way.
- The user tests on the garland from the UI. A release = version in `config.yaml`, `CHANGELOG.md`, push to `main`
  (GitHub Actions builds the image), then an update in Home Assistant.
- Any commit or push needs a new explicit approval.

## Prompt for next session
```
Repository: home-assistant-addons, add-on folder twinkly_garland. Reply to me in Russian.
Read first: the repository CLAUDE.md, twinkly_garland/HANDOFF.md (top section), twinkly_garland/docs/tasks/00-index.md
and docs/tasks/03-sparks-motion.md. There is no ARCHITECTURE.md.
Do task 03; first ask me how the sparks of 0.46.0 and the contrast over a base look on the tree.
No commit or push without my explicit ok.
```
