# 32: The first load of the page

## Goal
Item 10 of the scan.

## Scope
- `Cache-Control: immutable` for the hashed files; lazy loading of the pages that are not the Library.

## Constraints
- `index.html` stays `no-cache`.

## Verification
Sizes of the first load before and after; `ng build`; tests.

## Definition of Done
Tests pass; CHANGELOG.
