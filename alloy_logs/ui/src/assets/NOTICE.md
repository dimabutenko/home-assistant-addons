# Files taken from Grafana Alloy

Both files come from `internal/web/ui/src/` of [grafana/alloy](https://github.com/grafana/alloy) at tag `v1.23.0`,
licensed under Apache-2.0 (<https://www.apache.org/licenses/LICENSE-2.0>).

- `alloy-logo.svg`: `images/logo.svg`. Changed: the `<style>` element is replaced by `fill` attributes, so that the CSP of the
  page cannot block the colour. The logo is a Grafana Labs trademark; Apache-2.0 grants no trademark rights. It is used here
  only to mark the page that belongs to Alloy.
- `roboto-latin-400.woff2`: `static/fonts/roboto-v30-latin-regular.woff2`, unchanged. Roboto, Copyright 2011 Google Inc.,
  Apache-2.0 (from the font's own metadata).
