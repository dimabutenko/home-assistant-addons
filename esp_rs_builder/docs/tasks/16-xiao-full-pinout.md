# 16 — XIAO ESP32-C6: complete pinout drawing (power pins and extra pads)

## Goal
The pinout drawing of `xiao_esp32c6` shows the whole board, not only the 14 GPIO castellations: the power/ground pins (5V, 3V3, GND) and the extra pads that are not on the two side rows (pads in the middle / on the underside of the board) appear at their real positions, labelled, so the user sees what is wired where and can plan a build. Power/ground pins are drawn but cannot be assigned; extra GPIO pads are drawn, labelled, and assignable with a warning that they are hard to solder.

## Scope
- **Research first (blocking, not from memory):** list every pin and pad of the XIAO ESP32-C6 (side rows incl. 5V/GND/3V3, the extra pads, which GPIO or signal each one is, e.g. SWD/JTAG, USB, RESET/boot pads) from the Seeed wiki, the schematic and `pins_arduino.h`; write the sources in the board schema `description`. Use the `hobby-kit:researcher` agent; mark anything that cannot be confirmed as unverified and leave it out of the drawing.
- **Schema model** (`schemas/boards/xiao_esp32c6.json`, `schema.rs`): a board lists non-GPIO pins in a new array (e.g. `fixed[]`: `id`, `label`, `kind` = `power` | `ground` | `reset` | ..., `ui`); they are served to the UI but are never valid values for a pin field and never reach codegen. Extra GPIO pads go to `pins[]` with `label` and `ui` like the others plus a flag (e.g. `pad`), which the validator turns into a warning ("pad on the underside, needs soldering"). Loader errors for malformed entries like in task 09.
- **UI** (**the old `ui/` was removed in task 26 and the pinout drawing was not ported: this part now means building the drawing in `web/`**; formerly `ui/lib/pinout.js`, `app.js`, `style.css`): draw the fixed pins (distinct colour, not clickable for assignment), the extra pads at their `ui` positions, and a legend; the drawing may need a taller/wider viewBox. Pin-label hint and assign-by-click keep working for GPIO pins only.
- **Docs:** `ARCHITECTURE.md` (board schema), README (what the drawing shows), `CHANGELOG.md` + minor version bump.
- **Out of scope:** other boards, a board editor, ESP32-S3 drawing changes, any firmware change (the RF-switch init from the task 09 risk stays a separate item).

## Constraints
- Single source of truth = `schemas/`; no board facts in code. YAML keeps storing GPIO numbers.
- No new dependencies. Everything in English. Request format of `/api/*` unchanged (the board JSON only gains optional fields; chip-level boards stay valid and unchanged).
- Do not claim browser verification of the drawing.

## Verification
- `cargo test --workspace` (cargo from `~/.cargo/bin`): tests for loading `fixed[]`, rejecting malformed entries, a fixed pin used as a pin value being an error, an extra pad giving a warning, chip-level boards unchanged, `from_dir` == `embedded`.
- `cargo clippy --workspace --all-targets` clean.
- `cd ui && node --test test/` (+ new tests for the pinout model with fixed pins and pads) and `node --check` on changed `.js`.
- `builder-server` locally: `GET /api/boards` returns the new fields for `xiao_esp32c6`.
- **Cannot run here:** looking at the drawing in a browser; a real XIAO board. Say so in HANDOFF.

## Definition of Done
- Researched, sourced pin/pad list; schema + engine + UI implemented; tests green; docs, CHANGELOG, version bump; `00-index.md` and `HANDOFF.md` updated with the next-session prompt.

## Result (2026-11-30)
- Research (researcher agent, wiki + schematic sheets 3-4 + `pins_arduino.h`): side pins and GPIOs confirmed; schematic has TP1..TP8 (3V3, BOOT, GND, MTMS=GPIO4, MTDI=GPIO5, MTCK=GPIO6, MTDO=GPIO7, EN), BAT+/BAT-, U.FL. **No primary source gives the positions of the extra pads**, so per the spec they are left out of the drawing (recorded in the board `description` and `ARCHITECTURE.md`); the 2.54 mm pitch and the left/right split are also not stated in text (the split is the usual XIAO layout and matches the schematic's numbering).
- Done: `fixed[]` (checked in `schema.rs`, served to the UI), `pad` flag warning in `validate.rs`, XIAO gets 5V/GND/3V3, `web/src/app/device/pinout.ts|pinout-logic.ts` shown in the device page board card, tests (`fixed_pins_are_served_checked_and_never_gpio`, `extra_pad_gpio_gives_a_soldering_warning`, 5 pinout-logic specs), docs, 0.19.0.
- Scope change: assign-by-click was not rebuilt (the old drawing had it); the drawing is read-only. The "pad" path has no shipped data.
- Follow-up (needs a human with the board or the Seeed back-view picture): positions of TP4..TP7 / battery pads / U.FL, then add them to `pins[]` (`flags: ["pad"]`) and `fixed[]`.
