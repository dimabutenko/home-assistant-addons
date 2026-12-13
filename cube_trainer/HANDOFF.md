# Cube Trainer: handoff

## Status
Task 01 is IN_PROGRESS: works on the PC with the real cube, phones and ingress not tried.

## Done
Add-on skeleton, page, Node server with saved cube address, docs.

## Verification
- `npm test`: passed. `npm run build`: OK.
- PC (localhost) with GAN 12 ui FreePlay: connected with a typed address, moves shown (user report).
- NOT run: Docker image build (no Docker on this PC), the add-on in Home Assistant, ingress,
  Android, iPhone.

## Decisions
See `ARCHITECTURE.md`. New dependencies: `gan-web-bluetooth` 3.0.2, `esbuild` 0.28.2 (dev),
images `node:24-alpine` and `nginx:1.28-alpine`. No extra add-on privileges.

## Open questions
- Is Web Bluetooth allowed inside the Home Assistant ingress frame?
- iPhone with Bluefy is untested.
- Brute-forcing the address (as Cubeast does for some GAN cubes) was considered and dropped:
  one user, one cube, saving the typed address is enough.
- Push to GitHub needs the user's approval.

## Next session prompt
```
Add-on cube_trainer. Read cube_trainer/ARCHITECTURE.md, cube_trainer/HANDOFF.md and
cube_trainer/docs/tasks/01-prototype-connect-moves.md. I tried the prototype with the cube:
<what happened on PC / Android / iPhone>. Finish task 01, then spec task 02 (scramble and timer).
```
