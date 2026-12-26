#!/bin/sh
# The headers of the switched page, against a running serve.sh. Prints OK or what failed.
u=http://127.0.0.1:12430
fail=0
check() { if ! eval "$2"; then echo "FAIL: $1"; fail=1; fi; }
a=$(curl -sD - "$u/pipeline/")
b=$(curl -sD - "$u/pipeline/index.html" -H 'If-Modified-Since: Fri, 01 Jan 2100 00:00:00 GMT' -H 'If-None-Match: *')
nonce() { printf '%s' "$1" | sed -n "s/.*'nonce-\([0-9a-f]*\)'.*/\1/p"; }
na=$(nonce "$a"); nb=$(nonce "$b")
check "nonce in the header" '[ ${#na} = 32 ]'
check "nonce in the page" 'printf %s "$a" | grep -qi "ngCspNonce=\"$na\""'
check "no placeholder left" '! printf %s "$a" | grep -q CSP_NONCE'
check "a new nonce for every request" '[ "$na" != "$nb" ]'
check "never 304" 'printf %s "$b" | head -1 | grep -q " 200"'
check "no-store, no validators" 'printf %s "$a" | grep -qi "^Cache-Control: no-store" && ! printf %s "$a" | grep -qiE "^(ETag|Last-Modified):"'
js=$(printf '%s' "$a" | grep -o 'main-[A-Z0-9]*\.js' | head -1)
h=$(curl -sI "$u/pipeline/$js")
check "scripts: self only, revalidated" 'printf %s "$h" | grep -qi "default-src .self.\s*$" && printf %s "$h" | grep -qi "^Cache-Control: no-cache"'
check "/pipeline redirects" 'curl -sI "$u/pipeline" | grep -qi "^Location: pipeline/"'
for p in reload support; do check "/-/$p is blocked" '[ "$(curl -so /dev/null -w "%{http_code}" "$u/-/$p")" = 403 ]'; done
check "the API" 'curl -sf "$u/pipeline/api/pipeline" | grep -q "\"editable\""'
[ $fail = 0 ] && echo OK
exit $fail
