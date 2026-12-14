# Checks

Run from `twinkly_garland/`: every `python tests/test_*.py` (numpy, fastapi deps of the add-on; no Home Assistant, no garland).

- `golden/examples_0_20_1.json`: the examples as shipped in 0.20.1 (the golden frames were taken from them; the shipped examples changed in 0.21.0).
- `golden/frames.npz`: frames of every example above and of `edge_cases.py` (wall and tree layout, three states of the inputs, five frames with the `prev()` feedback), computed by the scalar engine of 0.20.0 before it was removed. The test allows 2 steps of a colour channel.
- `golden/errors.json`: messages and lines of the formula mistakes (scalar engine, except two deliberate changes, see CHANGELOG 0.20.1).
- Adding a construct to the language: add it to `edge_cases.py` and extend the golden file only from a reference that is not the code under test (the scalar engine no longer exists: use the previous release or a hand-checked formula).
- `test_upgrade.py`: the changes of `/data` at start-up (channels into the effects, old files deleted) and the effect
  names of `api/play`.
- `test_ahead.py`: thumbnails computed ahead: only what is missing, a change stops the pass.
- `test_rounds.py`: the palette of a layer inside a pattern and the choice of the effects of a `random` round.
- `test_sparks.py`: every variant of the "Sparks" layer (same seed, same frames), the share of lit LEDs, "never side by
  side", no jump from dark to full, following the layer below.
- `test_ui_texts.py`: every setting has a "?" text (`app/static/help.js`, `ru-help.js`), every text of the scan scripts
  and every name the add-on sends has a Russian one (`ru.js`), and `ru.js` holds nothing unused.
- `test_web_texts.py`: every text of `web/` has a Russian one (`web/src/app/i18n.ts` or `ru.js`) and every "?" its help.
- The tests use a temporary `DATA_DIR` and delete it on exit.
