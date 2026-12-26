# Spike of the component graph (task 39)

Throwaway prototype: `ngx-vflow` over the `dagre` layout of the React page, on the model of `ui/src/model/`.
Not a part of the add-on.

## Run
Needs Node, Go, nginx and, for the check, Edge. `<work>` is an empty folder outside the repository.

```sh
npm install && npm run build
./serve.sh config <work>          # page: http://127.0.0.1:12390/pipeline/
node check.mjs <work> [dark]      # measures the points below; needs the sample config
nginx -p <work> -c nginx.conf -s stop    # and kill the backend process
```

nginx sends the CSP of `ARCHITECTURE.md`. Component health is made up in `nginx.conf`, the line counters in the page.

## Result (2026-12-26, headless Edge, nginx on Windows, light and dark: no CSP violation, empty console)

| Point of the task | Mark | Note |
|---|---|---|
| Custom tiles with tooltips | works | Own tooltip on the CDK overlay (`matTooltip` is plain text). Tap and the `?` mark: not prototyped |
| Left-to-right layout | works | The `dagre` code of the React page |
| Fit to view | works | On load and by a button |
| Pan and zoom | works | Drag and wheel; pinch not tried |
| Lines of two kinds | works | Solid and dashed by CSS |
| Connect by drag with a validity check | works | `Wiring.matches`; pointer only, the library has no keyboard access to handles |
| Click, hover, keyboard focus on lines | works | With own code: tooltip from `focusin`, Enter and Escape on the capture phase |
| Legend panel | works | `vPanel` |
| CSP of task 38 | partly | Needs `patch.mjs`, see below |

Also seen: new data in a tile does not move the layout or the focus.

## What the library needs
- **CSP:** its edge template has a static `style` attribute on the 20px hit stroke. Angular writes it with
  `setAttribute`, the browser blocks it, and lines cannot be hovered or clicked. `patch.mjs` removes the attribute from
  the installed package before the build and fails if it cannot; the rule is in `src/styles.scss`. Not chosen:
  `style-src-attr 'unsafe-hashes' 'sha256-...'` in nginx (not tried).
- **Keys:** the library stops `keydown` of its tiles and lines; read it on the capture phase and call
  `preventDefault` for a handled Enter.
- **Theme:** the canvas is white unless `--v-background` is set.
