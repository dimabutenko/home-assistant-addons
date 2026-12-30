# 34. Time limits of the calls to a garland (1.6.9)

**Goal.** A connection the garland leaves unanswered (about 133 s, task 33) must not hold the device lock. Ticket #297.

**Scope.** `app/device.py` (3 s connect, 10 s read for every call; a logged second try), `app/live.py` (the ping loop
gives up after 30 s, not after 40 errors, and pauses after a failure); `tests/test_timeouts.py`; CHANGELOG, DOCS.

**Constraints.** No new options, privileges or dependencies.

**Verification.** All `tests/test_*.py` and `edge_cases.py`; on Home Assistant after about a day: no `slow ping` of
about 133 s, no timeout of `api/play`, what the `no connection from port` lines say.

**Definition of Done.** 1.6.9 runs on Home Assistant for a day without a slow start of this kind; the ticket is updated.
