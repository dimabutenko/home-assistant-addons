---
name: new-addon
description: Checklist for creating a NEW Home Assistant add-on folder in this repository (files, icons, docs, tests, reference row, addon-check). Use before writing the first file of a new add-on.
---
# new-addon

Input: add-on name and one-line purpose. Read `.claude/rules/addon-manifest.md` and `.claude/skills/addon-check/reference.md` first, and one similar add-on as a model (e.g. `hutor_camera_metrics`).

Create, in `<slug>/` (folder name = slug with `_`):
1. `config.yaml` (name, version `0.1.0`, slug, description, url, arch, startup, options + matching schema, minimal privileges), `translations/en.yaml` (every option).
2. `Dockerfile` (pinned base image and dependency versions) and the code; Python deps in a pinned `requirements.txt`.
3. `README.md` (short), `DOCS.md` (setup, options table, what it reads/writes, troubleshooting), `CHANGELOG.md` (top entry = version).
4. `icon.png` 128x128 and `logo.png` 250x100: draw them with Pillow in the style of the other add-ons (dark rounded square, one accent colour, a simple symbol; the logo is the icon centred on a transparent canvas). Look at an existing icon before drawing.
5. Tests in `tests/` that run without network, and a row for the add-on in `.claude/skills/addon-check/reference.md`.
6. For a multi-step add-on: `ARCHITECTURE.md`, `HANDOFF.md`, `docs/tasks/00-index.md` and task specs (`new-task`) BEFORE the code; at most 1-2 small tasks per session.
7. Run the `addon-check` skill and show its result table. Commit each verified unit with explicit paths; never push without approval (root `CLAUDE.md`, "Git").

Do not mark the add-on done while any item above is missing.
