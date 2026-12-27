# 33. Log where a slow start of a live effect waits (1.6.8)

**Goal.** Find why `api/play` sometimes takes 20-140 s (Home Assistant times out at 120 s). Vikunja ticket #297.

**Scope.** `app/timing.py` (new), timing points in `app/main.py`, `app/live.py`, `app/layered.py`; a test; CHANGELOG, DOCS.

**Constraints.** Diagnostics only: no change of behaviour, options or privileges; a start in the usual time logs nothing.

**Verification.** `python tests/test_timing.py` and the other tests; on Home Assistant: `slow start`,
`start still running after`, `slow ping` in the add-on log.

**Definition of Done.** 1.6.8 runs on Home Assistant, a slow start is caught, the cause is written into the ticket.
