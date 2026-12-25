# 21 — A click on a block opens its form

**Goal:** the form is the first thing a block shows; viewing the code and deleting are done from it (user remark on task 19).

## Scope
- A click on a block with a form and no page of its own (sources, discovery, outputs) opens the form. A block without a
  form opens its text, as before.
- The form panel has **Code** (the text of the block, with **Edit** and **Settings** to go back) and **Delete**.
- Label Rules: the **Settings** tile opens the same panel; the **Source** button of the header goes away.
- Processor: the header button becomes **Settings** and opens the same panel, which also has **Add stage**.

## Constraints
No new form or save code. Unsaved input hides **Code** and **Delete**.

## Verification
`npm test`, `npm run build`; headless Edge behind the CSP: the click paths above, Code and back, Delete, unsaved input.

## Definition of Done
Checks green, committed (0.15.0); the user has seen it.
