# Spike of the component graph with `@foblex/flow` 19.5.0 (task 39)

The `ngx-vflow` prototype of `../` again: same data, model, `dagre`, tiles and CSP. Not a part of the add-on.

## Run
```sh
npm install && npm run build
./serve.sh ../config <work>      # page: http://127.0.0.1:12393/pipeline/
node check.mjs <work> [dark]
nginx -p <work> -c nginx.conf -s stop    # and kill the backend process
```

## Native look (`native/`)
The same page with `@foblex/flow/styles/default` and default nodes and connectors, on 12396: `npx ng build` and
`./serve.sh ../../config <work>` in `native/`. No kind colours, icons or health border: those are now text in the node.
A default node is 120px wide, so the names wrap and `dagre` runs again with the rendered heights. The rings at the
line ends are the theme's reassign handles (reassigning is off here). `../check.mjs` with the port changed to 12396
passes in light and dark: no CSP violation, empty console.

## Look of the examples (`look/`)
The user likes the call center, marketing automation and AI model builder examples of flow.foblex.com. `look/` follows
the last two on 12398 (`npx ng build`, `./serve.sh ../../config <work>`): 224x84 cards, dotted background, arrows,
minimap, toolbar and a switch of direction (top to bottom by default). `../check.mjs` with this port and `.toolbar .fit`
passes in light and dark: no CSP violation, empty console.
Its pan step starts on the toolbar here (reports `[0,0]`); moved lower, the pan works.

**The arrow markers of the library break the CSP** (`f-connection-marker-arrow` and `svg[fMarker]`): they are inserted
through `innerHTML` with a `style` attribute. `look/` draws its own `<marker>` with `marker-end` in CSS.

## Result (2026-12-26, headless Edge, nginx on Windows, light and dark: no CSP violation, empty console)
All points of the task work. Compared with `ngx-vflow`:

| | `ngx-vflow` 3.0.1 | `@foblex/flow` 19.5.0 |
|---|---|---|
| CSP of task 38 | `patch.mjs` edits the package | Works as installed |
| Keyboard | Tab over tiles, then lines; no connecting | One tab stop, arrows over tiles and lines, `C` connects |
| Invalid drop targets | A validator function | A list of allowed targets per connector; an empty list means "any" |
| Tooltip on keyboard focus | `focusin` | Own code on `aria-activedescendant` (DOM focus stays on the canvas) |
| Legend | `vPanel` | Own positioned block |
| Fixed tiles | An input | No `fDragHandle` is not enough: `fNodeDraggingDisabled`, or Space moves a tile |
| Styles | Own CSS | Own CSS; only the canvas and line parts of its theme (the rest fights the tiles) |
| Library in the minified bundle | 144 kB | 388 kB |
| Initial total (transfer) | 551 kB (142 kB) | 787 kB (180 kB) |

Not handled: the screen reader instructions of the library also name moving and deleting, which the page does not
offer (`withA11y({ messages })` changes the text). Not tried: touch, pinch, a screen reader.

## Recommendation
`@foblex/flow`: no patch of a third-party package in the image build, and connecting works from the keyboard. The
price is about 38 kB more to transfer and one tab stop instead of Tab over the tiles.
