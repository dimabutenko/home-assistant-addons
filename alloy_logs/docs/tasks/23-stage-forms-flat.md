# 23 — Forms for the processing stages, part 2

**Goal:** every stage without nested blocks is edited in a form (user request).

## Scope
- Forms for `cri`, `decolorize`, `docker`, `drop`, `eventlogmessage`, `geoip`, `json`, `label_keep`, `limit`, `logfmt`, `luhn`,
  `output`, `pack`, `pattern`, `sampling`, `split_json`, `structured_metadata_drop`, `tenant`, `timestamp`, `windowsevent`.
- A field for fractional numbers (`sampling`, `limit`).
- A combination that Alloy rejects (`drop`, `json`, `logfmt`, `tenant`, `limit`, `geoip`) is reported in the form.

## Constraints
Declarations only, on the form of task 22. Facts from the sources of Alloy v1.23.0.

## Verification
`npm test`, `npm run build`, `tests/test_addon.py`; every new form filled and loaded with Alloy 1.23.0; headless Edge behind the
CSP: new stage, open, save.

## Definition of Done
Checks green, committed (0.17.0); the user has seen it.
