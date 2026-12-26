# alloy_logs — technical rules
- Architecture: `ARCHITECTURE.md`. State and next step: `HANDOFF.md`, `docs/tasks/00-index.md`.
- Checks: `python tests/test_addon.py`; in `backend/`: `go vet ./... && go test ./...` (`ALLOY_CONFIG_DIR=<folder>` also checks real files); in `ui/`: `npm test && npm run build`; in `web/`: `npm run build`.
- The Alloy page CSP is `default-src 'self'`: no inline or external scripts. Only relative URLs, no `target="_top"`.
- Live system: only `GET /api/v0/web/...`, `/-/ready`, `/-/healthy`, `/metrics`. `/-/reload` reloads on GET too; never probe it or `/-/support`.
