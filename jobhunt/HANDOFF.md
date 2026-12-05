# JobHunt add-on - handoff

## Active task
02 Add-on skeleton, install and smoke check: DONE (2026-12-05). Commit 21dc975 pushed; installed as
`896c87a1_jobhunt` 0.1.0 on the owner's Home Assistant (aarch64); admin and a non-admin user work through ingress.

## Done
- 2026-12-05: version 0.1.1 for core image `0.1.1` (resume import fixes, core change plan 000006).
- `config.yaml` (version 0.1.0 at first, image `ghcr.io/dimabutenko/jobhunt`, aarch64 + amd64, ingress 8080, no ports, no extra
  privileges, watchdog `/health/live`, `JobHunt__HomeAssistant__Enabled=true`), `README.md`, `CHANGELOG.md`,
  `icon.png` 128x128, `logo.png` 250x100 (drawn with Pillow).
- `addon-check` run by hand (see task 02, Progress). Image 0.1.0 pulls anonymously with amd64 and arm64.

## Decisions
- No Dockerfile and no CI workflow here: the image is built and published by the core repository
  (`dimabutenko/job-hunt`, `.github/workflows/publish-image.yml`, `v*` tag). The add-on `version` equals the image tag.
- `url` points to this folder, not to the core repository (private).
- No setup code in Home Assistant mode: the first Home Assistant administrator who opens the panel becomes the admin
  (core ADR 000005). Task 02 spec updated accordingly.
- The image starts as root, chowns `/data` to uid 1654 and switches with `setpriv`; default AppArmor profile, no
  `apparmor: false`. If the Supervisor's profile blocks `chown`/`setpriv`, that is a core change, not an add-on one.

## Open
- The Home Assistant connector did not list the new add-on as a log source yet; the add-on log was pasted by the
  owner. SSH from the agent was blocked by the session's permission mode.

## Next
No planned add-on task remains. A new add-on version follows each new core image tag (bump `version` and
`CHANGELOG.md`). The next work is the stage 1 UAT in the core repository (`dimabutenko/job-hunt`,
`.claude-docs/03_uat/000001-stage1-core-profile-sources-scoring-plan.md`) on this installation.