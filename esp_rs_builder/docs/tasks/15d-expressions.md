# 15d — Expressions: the safe replacement for `lambda`

> Part of the split of task 15 (decision D1 in `ARCHITECTURE.md`: no user Rust, no escape hatch; a small expression language compiled by the engine). Needs 15a-15c.

## Goal
Where ESPHome users write `lambda: 'return x * 0.5 + 2;'` they write a typed expression `expression: "x * 0.5 + 2"` instead. The engine parses it (hand-written parser, no new dependency), type-checks it against the schema catalog and emits Rust with `quote`; the device runs plain `f32`/`bool` arithmetic with no allocation and no panic.

## Scope
- **Grammar (written down in `docs/EXPRESSIONS.md` and in `ARCHITECTURE.md`):** numbers (`1`, `0.5`, `-3`, `1e3`), the booleans `true`/`false`, the variable `x` (only where the context provides it: a filter's input, `on_value`), `state(<id>)` = current value of a sensor (`f32`), switch or binary sensor (`bool`) by entity id, arithmetic `+ - * / %`, comparisons `< <= > >= == !=`, logic `&& || !`, parentheses, `if(cond, a, b)`, and the functions `abs`, `min`, `max`, `clamp(v, lo, hi)`. Two types only: `f32` and `bool`; no implicit conversion (a number used as a condition is a type error). **No** loops, assignments, strings, user functions or recursion.
- **Where it plugs in** (each addition is a catalog entry, not hard-coded): filter `expression` (input `x`, result `f32`; ESPHome's `lambda` filter equivalent, with `return NAN`-style dropping expressed as an optional `drop_if: <bool expression>`), condition `expression` (result `bool`) usable in `if` and anywhere a condition goes, action value expressions are **not** added (out of scope).
- **Engine:** `crates/builder-engine/src/expr.rs` (lexer, precedence-climbing parser, type checker, `quote` emitter). Limits enforced with errors at the YAML path: <= 256 characters, nesting depth <= 16, <= 8 distinct `state(...)` references per expression. Every `state(id)` must resolve to an existing entity of a readable kind (reuses the 15b id checks). Syntax errors report line-less but column-accurate messages (`column N: expected ...`) at the YAML path of the string.
- **Firmware:** needs only a handful of inline helpers (`runtime::expr::{rem, min, max, clamp, abs}` written with plain float comparisons, so no `libm`); `%` is `f32` remainder with the semantics fixed in the doc (e.g. `a - b * trunc(a / b)` implemented without `libm`: check what `core` offers on the target and say so). Division by zero, NaN and infinities follow IEEE rules and never panic; comparisons with NaN are false.
- **Security (D1):** an expression can reach only what the grammar names; the generated source contains no text from the user other than numbers, validated ids and operators emitted from AST nodes; the build host never compiles user-written Rust. Add tests that try to smuggle code (`}`; `);`; unicode; very long input; deep nesting) and assert a clean error.
- Docs: `docs/EXPRESSIONS.md`, `ARCHITECTURE.md`, README (migration table: common ESPHome lambdas -> expressions, with a clear list of what cannot be expressed), CHANGELOG + minor version bump.
- **Out of scope:** text/string lambdas, `id(x).state = ...` writes, `static` variables inside lambdas, calling C++ from YAML, an `expression` value anywhere other than the places listed, UI (15e).

## Constraints
- No new dependency in `crates/` or `firmware/` (record in HANDOFF if `libm` turns out to be unavoidable; the default answer is no).
- Deterministic codegen; every error has a YAML path; strict `no_std` rules of the firmware.
- The emitted Rust for an expression must not be able to panic (no integer arithmetic, no indexing, no `unwrap`).

## Verification
- `cargo test --workspace` including a table of expression -> expected value tests evaluated on the host (emit and evaluate with a tiny interpreter in the test, or compile the helpers as a host module shared by test and firmware if the crate layout allows; choose and record), parse-error tests, injection tests, limits tests; `cargo clippy --workspace --all-targets`.
- `cargo check` of `firmware/` for `esp32c6` with a generated.rs that uses a filter expression and a condition expression.
- Not verifiable here: hardware behaviour.

## Definition of Done
- Grammar documented, parser/type checker/emitter done with the limits, filter and condition integration done, injection tests pass, docs/CHANGELOG/version updated, `00-index.md` + `HANDOFF.md` updated (next: 15e).
