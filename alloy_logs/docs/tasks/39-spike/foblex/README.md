# Spike of the component graph with `@foblex/flow` 19.5.0 (task 39)

The `ngx-vflow` prototype of `../` again: same data, model, `dagre`, tiles and CSP. Not a part of the add-on.

## Run
```sh
npm install && npm run build
./serve.sh ../config <work>      # page: http://127.0.0.1:12393/pipeline/
node check.mjs <work> [dark]
nginx -p <work> -c nginx.conf -s stop    # and kill the backend process
```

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
offer (`withA11y({ messages })` changes the text). Not tried: touch, pinch, a screen reader, the look of the library's
own theme.

## Recommendation
`@foblex/flow`: no patch of a third-party package in the image build, and connecting works from the keyboard. The
price is about 38 kB more to transfer and one tab stop instead of Tab over the tiles.
