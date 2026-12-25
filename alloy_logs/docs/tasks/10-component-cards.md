# 10 — Component cards with type, counts and counters (0.6.0)

**Goal:** the component graph shows at a glance what each component is, how much it holds and how fast lines go through it.

## Scope
`backend/pipeline.go`, `ui/`, `config.yaml`, `CHANGELOG.md`, `DOCS.md`, `README.md`, `ARCHITECTURE.md`.

- Card of the same size as before (250x64): an icon and a background per kind (label rules, source, processing, output, other),
  a readable name of the type (all `loki.*` components; others keep the technical name), the label under it, smaller.
- Health is only the left stripe (green / red).
- Bottom right: number of stages of a `loki.process`, number of rules of a `loki.relabel` (new field `rules` of the parser).
- Top right: lines per second of the syslog, journal and HTTP push sources and of `loki.write`.
- Hover: name, technical type, file and line, totals since Alloy started (received, parse errors, dropped, sent, retries).
- The legend of the kinds. All texts in English.
- Counters come from `GET /metrics` of Alloy (already proxied), read every 5 seconds while the graph is visible.

The approved picture: a small card, no list of stages or in/out on it, no health text in the hover box.

## Constraints
- No new dependencies, options or privileges. Icons are copied from `@grafana/alloy-pipeline-graph` 0.3.0 (Apache-2.0).
- On HA the agent only reads (`GET /api/v0/web/...`, `/-/ready`, `/-/healthy`, `/metrics`).

## Verification
- `python tests/test_addon.py`, `go vet ./... && go test ./...`, `npm test && npm run build`, the `addon-check` skill.
- Headless Edge: the built UI and backend behind a proxy with the nginx paths and the CSP, against a local Alloy.
- After the push and the user's update: version 0.6.0, started, no errors, the counter names present.

## Definition of Done
Checks green, pushed after approval, HA checks passed. What did not run is listed in `HANDOFF.md`.
