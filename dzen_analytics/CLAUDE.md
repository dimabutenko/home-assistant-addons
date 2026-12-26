# DzenAnalytics add-on

Upstream [DzenAnalytics](https://github.com/DEADover/DzenAnalytics) built from source, plus our server storage.

- Design: `ARCHITECTURE.md`. Status and next step: `HANDOFF.md`. Tasks: `docs/tasks/`.
- Upstream update: `ARG UPSTREAM_VERSION` in `Dockerfile`, then run `web/apply.sh` on the new source, build, upstream
  tests and `tests/e2e.mjs`.
- Checks: `python -m unittest discover -s tests`; browser test: see the header of `tests/e2e.mjs`.
- No Docker on the development machine: the image is built by CI only.
- Never send test data to a real Zenmoney account.
