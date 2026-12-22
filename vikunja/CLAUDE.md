# CLAUDE.md — vikunja

Home Assistant add-on for Vikunja (self-hosted to-do app), served through ingress with automatic sign-in.

- Read `ARCHITECTURE.md`, `HANDOFF.md`, then the next spec in `docs/tasks/`.
- Repository rules: root `CLAUDE.md` and `.claude/rules/addon-manifest.md`.
- Data lives in `/data` only (database, files, generated secrets, auto-login credentials). Never put them in the image or the repo.
- Keep the slug `vikunja`. Pin the Vikunja version, base images and npm/Go build inputs.
- Vikunja source is MIT/AGPL-licensed upstream (`go-vikunja/vikunja`): check the license file of the pinned tag before publishing an image, and keep notices.
- Public repository: no addresses, tokens, user names or passwords of the real installation.
