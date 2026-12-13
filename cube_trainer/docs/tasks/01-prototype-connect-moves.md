# 01. Prototype: connect the cube and show moves

## Goal
Prove that the cube connects from a browser through Home Assistant ingress and reports moves.

## Scope
Add-on skeleton, one page: connect/disconnect, cube net, move list, battery, manual MAC.

## Constraints
No backend, no stored history, no extra privileges.

## Verification
`npm test`, `npm run build`; then on real hardware: PC (localhost), Android and iPhone (ingress over HTTPS).

## Definition of Done
Turning the real cube shows the matching moves and state on a PC and on a phone through Home Assistant.
