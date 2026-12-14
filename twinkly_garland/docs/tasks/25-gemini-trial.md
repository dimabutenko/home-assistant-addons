# 25: A trial of effects from a description by Gemini (after 24, before 06)

## Goal
The user can judge whether effects made by a language model from a description are good enough for the add-on.

## Request (user, 2026-12-14)
Try the neural net after the generator and before task 06. Gemini is set up in the user's Home Assistant.

## Scope
- A trial script, no page and no release: a few descriptions, the catalogue of patterns, settings and palettes in the
  prompt, `ai_task.generate_data` of Home Assistant, several effects per description.
- Every answer goes through `layered.clean`; invalid ones are counted, not repaired by hand.
- Rendered previews (GIFs, untracked) on the tree and wall layouts for the user, with the description of each.

## Constraints
- First check that the action and a Gemini entity exist. Calling it has no physical effect, but it sends the prompt to
  Google: the prompt holds the catalogue and the description only, no names of entities or devices.
- Nothing in Home Assistant is changed. No address or token in the repository.

## Verification
- The number of answers, of valid effects, and the time of one request.

## Definition of Done
- The user's verdict is recorded here; a task for the page is specified only if the user wants it.
