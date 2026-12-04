# 01 - Check ingress user headers on the real instance

## Goal
Confirm that the owner's Supervisor sends `X-Ingress-Path`, `X-Remote-User-Id`, `X-Remote-User-Name` and
`X-Remote-User-Display-Name` to ingress add-ons, and from which address, before the core implements sign-in by the
Home Assistant user (job-hunt ADR 000005, change plan 000005 step 1).

## Scope
- Read the Supervisor version through the Supervisor API (`HA_URL` + `HA_TOKEN`, read-only).
- Compare it with the Supervisor release that added the user headers to ingress requests (look it up, cite the source).
- Read the ingress proxy address the Supervisor uses (expected `172.30.32.2`).

## Constraints
- Read-only. Do not install, start or change add-ons; never print the token or the address.

## Verification
- Supervisor version and the cited release are recorded in this file under Result.

## Definition of Done
- Result recorded; if the headers are not available, job-hunt ADR 000005 goes back to the owner.

## Result (2026-12-04)
- Core `homeassistant/components/hassio/ingress.py` (dev): sets `X-Ingress-Path: /api/hassio_ingress/<token>`,
  overwriting the client value.
- Supervisor `supervisor/api/ingress.py` (main): sets `X-Remote-User-Id`, `-Name`, `-Display-Name`, `-Groups` after
  copying the request headers; `_REQUEST_HEADERS_FILTER` drops the same headers sent by a client. The add-on is
  reached at `http://<add-on ip>:<ingress_port>`, so the peer is the Supervisor (expected `172.30.32.2`).
- Owner's instance: Core 2026.12.0. The Supervisor version could not be read with the long-lived token (401 on
  the Supervisor proxy); confirmed in practice at the first install (task 02).
