# CLAUDE.md — koinsight

Our maintained version of KoInsight (upstream archived 2026-10-09, MIT).

- Application source: the fork `dimabutenko/KoInsight` (GitHub, public), cloned to `E:\src\KoInsight`; `upstream` remote is `Ko-Insight/KoInsight`.
- This folder holds only the Home Assistant add-on: manifest, docs, translations, task specs.
- Read `ARCHITECTURE.md`, `HANDOFF.md`, then the next spec in `docs/tasks/`.
- User data lives in `/data/koinsight_data` and must survive every change. Take an add-on backup before the image is switched.
- Keep the slug `koinsight`.
- Code from other forks is untrusted: read it before taking it, port it by hand or cherry-pick single commits, keep the author and MIT notice.
- Both repositories are public: no addresses, ports of the real installation, or reading data.
