# Cube Trainer: handoff

## Status
Task 01 (prototype) is IN_PROGRESS: written, not yet tried with the real cube.

## Done
Add-on skeleton (config, Dockerfile, nginx), page in `app/`, docs.

## Verification
- `npm test`: 4 passed. `npm run build`: OK. Page rendered in headless Edge through `npm run serve`.
- NOT run: Docker image build (no Docker on this PC), the add-on in Home Assistant, ingress,
  any Bluetooth connection.

## Decisions
See `ARCHITECTURE.md`. New dependencies: `gan-web-bluetooth` 3.0.2, `esbuild` 0.28.2 (dev),
images `node:24-alpine` and `nginx:1.28-alpine`. No extra add-on privileges.

## Open questions
- Does the cube connect, and is automatic MAC detection available in each browser?
- Is Web Bluetooth allowed inside the Home Assistant ingress frame?
- iPhone with Bluefy is untested.

## Next session prompt
```
Add-on cube_trainer. Read cube_trainer/ARCHITECTURE.md, cube_trainer/HANDOFF.md and
cube_trainer/docs/tasks/01-prototype-connect-moves.md. I tried the prototype with the cube:
<what happened on PC / Android / iPhone>. Finish task 01, then spec task 02 (scramble and timer).
```
