# Handoff conventions for add-ons (read by the user-level /handoff skill)

Paths are relative to the add-on folder.

1. Set statuses in `docs/tasks/00-index.md` (`TODO` / `IN_PROGRESS` / `DONE` / `BLOCKED`).
2. The handoff file is `HANDOFF.md` with sections: **Status** (active task), **Completed artifacts**, **Decisions** (architecture, new dependencies with versions), **Blockers / open questions**, **Environment notes**, **Prompt for next session**.
3. State plainly what was verified and what could not run (missing toolchain, no hardware, no Home Assistant).
4. The prompt names the add-on folder, its `CLAUDE.md`, `ARCHITECTURE.md`, `HANDOFF.md` and the exact next `docs/tasks/NN-*.md`, plus what to update when done.
5. Commit finished, verified work in small commits as the repo `CLAUDE.md` "Git" section says (user is the only author, no AI trailers). Never push without explicit approval.
