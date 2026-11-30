# 21 — ESPHome Device Builder UI parity: research and decision (no product code)

> **DONE (2026-11-30).** Output: `docs/UI_PARITY.md`. Final decision (after a prototype review): **Angular + Angular Material (TypeScript)** reproducing the *structure* of the ESPHome Device Builder; ESPHome's WebSocket protocol is not implemented. Tasks re-planned: 17 kept, 18 superseded, 19/20 kept, 22-24 rewritten, 25 and 26 added.

## Goal
The user wants the front end to be a **full copy** of the ESPHome Device Builder UI (screens, navigation, behaviour, look), not an approximation. This task finds out exactly what that UI is and how it talks to its backend, and decides how to get it into this add-on. Output is a written inventory and a decision; later tasks (22-24) implement it. This **reverses** the 2026-11-27 decision "own CodeMirror editor, not a fork of the Device Builder frontend" (task 13), which was made for effort reasons: record the reversal in `ARCHITECTURE.md`.

## Scope
- **Source facts (from the real repositories, pinned by tag/commit, not from memory):** `esphome/device-builder-frontend` (Lit + TypeScript, Apache 2.0 per its README and PyPI page; confirm the LICENSE file and any third-party notices) and `esphome/device-builder` (backend, Apache 2.0). Record: the version we copy, build tooling (node/pnpm/rspack), size, runtime dependencies and their licences, whether a prebuilt `dist` is published (PyPI `esphome-device-builder-frontend`) and what it contains.
- **UI inventory** -> `docs/UI_PARITY.md`: every screen and dialog (devices dashboard, device card actions, wizard "new device", editor, component/board browser, logs, install/flash dialog, secrets, settings, update/adopt flows, empty/error states), navigation and URL routes, keyboard shortcuts, themes (light/dark), responsive behaviour, i18n. Screenshots of the reference are taken by the user or from the project's docs (do not invent). Mark each item **keep as is / adapt / drop (needs a backend we do not have: e.g. OTA, API encryption keys, ESPHome-only components)**.
- **Backend protocol inventory** (same file): every call the frontend makes (the research summary says the backend exposes ~60 commands over a WebSocket API plus HTTP routes): name, request/response shape, which UI feature uses it, and the equivalent in our server today (`/api/*`, `/ws`) or "missing". This is the contract tasks 22-23 implement.
- **Licence compliance:** what Apache 2.0 requires for a copy/modification (keep LICENSE, state changes, carry NOTICE, keep copyright headers) and the trademark side (name and logo "ESPHome": must not be presented as the official product; decide our own product name/branding while keeping the layout). Extend `NOTICE` accordingly.
- **Decision (written into `UI_PARITY.md` and `ARCHITECTURE.md`):** (A) vendor the prebuilt frontend bundle (like CodeMirror in task 13) and implement the backend protocol it expects; (B) vendor the frontend **source** and build it in CI/Docker (needs node in the build stage, allows branding/changes); (C) re-implement the same UI in our stack. Give a recommendation with effort, risk (protocol drift between ESPHome releases), and how component schemas (`schemas/`, single source of truth) feed the frontend's component catalogue.
- **Re-plan:** review tasks 17-20 against the inventory (the ESPHome model is one YAML per device in a config folder, plus a device list with status; our device store and build history may map one to one or be reshaped) and update their specs or mark them superseded; rewrite drafts 22-24 below into concrete tasks.
- **Out of scope:** any implementation, changing the schemas, firmware changes.

## Constraints
- Everything written in English; facts come from fetched sources and are cited (URL + version/commit) in `UI_PARITY.md`; anything not verified is labelled so.
- No code is copied into the repository in this task; no new dependency.
- Do not use the ESPHome name/logo in a way that suggests endorsement.

## Verification
- `docs/UI_PARITY.md` exists with: version pin, licence section, screen table, protocol table (every row has a status: have / missing / not applicable), the decision with a recommendation, and a list of open questions for the user.
- `ARCHITECTURE.md` carries the decision; `00-index.md`, tasks 17-20 and 22-24 updated; `HANDOFF.md` updated with the next-session prompt.
- Cannot be verified here: behaviour of the real ESPHome Device Builder on the user's Home Assistant (the user can run it side by side and send screenshots/notes).

## Definition of Done
- `UI_PARITY.md` complete, decision recorded, licence/NOTICE plan written, tasks 17-20 re-checked, 22-24 made concrete, index + `HANDOFF.md` updated, next-session prompt printed in chat.
