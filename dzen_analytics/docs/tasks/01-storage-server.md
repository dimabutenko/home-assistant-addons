# 01 Storage server

**Goal:** an HTTP storage service for the application data.
**Scope:** `server/server.py`, `tests/test_server.py`.
**Constraints:** standard library only; see ARCHITECTURE.md (revision, lease, migration flag).
**Verification:** `python -m unittest discover -s tests`.
**Definition of Done:** stale and locked writes are rejected atomically; data survives a restart.
