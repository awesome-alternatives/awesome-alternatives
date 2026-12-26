#!/usr/bin/env bash
set -euo pipefail

base=${1:?usage: smoke-image.sh <base-url>}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failures=0

fail() {
  echo "FAIL: $*" >&2
  failures=$((failures + 1))
}

fetch() {
  local name=$1 path=$2
  shift 2
  curl -s -o "$work/$name.body" -D "$work/$name.headers" -w '%{http_code}' "$@" "$base$path" > "$work/$name.status"
}

header() {
  grep -i "^$2:" "$work/$1.headers" | head -1 | cut -d: -f2- | tr -d '\r' | sed 's/^ *//'
}

expect_status() {
  local actual
  actual=$(cat "$work/$1.status")
  [ "$actual" = "$2" ] || fail "$1: status $actual, expected $2"
}

check_page() {
  local name=$1 path=$2 status=$3 type=$4
  fetch "$name-plain" "$path"
  fetch "$name-gzip" "$path" -H 'Accept-Encoding: gzip'
  expect_status "$name-plain" "$status"
  expect_status "$name-gzip" "$status"
  [ -z "$(header "$name-plain" Content-Encoding)" ] || fail "$name: compressed body sent to a client without gzip"
  [ "$(header "$name-gzip" Content-Encoding)" = gzip ] || fail "$name: no gzip for a client that accepts it"
  [[ "$(header "$name-plain" Content-Type)" == "$type"* ]] || fail "$name: Content-Type $(header "$name-plain" Content-Type), expected $type"
  [[ "$(header "$name-gzip" Content-Type)" == "$type"* ]] || fail "$name: gzip Content-Type $(header "$name-gzip" Content-Type), expected $type"
  [ "$(header "$name-gzip" Vary)" = Accept-Encoding ] || fail "$name: missing Vary: Accept-Encoding"
  [ "$(header "$name-plain" X-Content-Type-Options)" = nosniff ] || fail "$name: missing security headers"
  [ -s "$work/$name-plain.body" ] || fail "$name: empty body"
  gunzip -c "$work/$name-gzip.body" | cmp -s - "$work/$name-plain.body" || fail "$name: gzip and plain bodies differ"
}

fetch sitemap-index /sitemap-index.xml --compressed
sitemap=$(grep -o '<loc>[^<]*</loc>' "$work/sitemap-index.body" | head -1 | sed -E 's#<loc>https?://[^/]+##; s#</loc>##')
fetch sitemap "$sitemap" --compressed
pages=$(grep -o '<loc>[^<]*</loc>' "$work/sitemap.body" | sed -E 's#<loc>https?://[^/]+##; s#</loc>##')
compare=$(grep -m1 -E '^/compare/[^/]+/$' <<< "$pages")
localized_tool=$(grep -m1 -E '^/fr/tools/[^/]+/$' <<< "$pages")
tool=${localized_tool#/fr}

check_page home / 200 text/html
check_page localized-home /fr/ 200 text/html
check_page compare "$compare" 200 text/html
check_page localized-tool "$localized_tool" 200 text/html
check_page markdown "${tool%/}.md" 200 text/markdown
check_page sitemap "$sitemap" 200 text/xml
check_page not-found /no-such-page/ 404 text/html
check_page localized-not-found /fr/no-such-page/ 404 text/html

grep -q 'lang="fr"' "$work/localized-not-found-plain.body" || fail "localized-not-found: not the French 404 page"

fetch slashless "${compare%/}"
expect_status slashless 301
[ "$(header slashless Location)" = "$compare" ] || fail "slashless: Location $(header slashless Location), expected $compare"

[ "$(header home-plain Cache-Control)" = no-cache ] || fail "home: Cache-Control $(header home-plain Cache-Control), expected no-cache"
[ "$(header not-found-plain Cache-Control)" = no-cache ] || fail "not-found: Cache-Control $(header not-found-plain Cache-Control), expected no-cache"

asset=$(grep -o '/_astro/[^"]*\.css' "$work/home-plain.body" | head -1)
fetch asset "$asset"
expect_status asset 200
[ "$(header asset Cache-Control)" = "public, max-age=31536000, immutable" ] || fail "asset: Cache-Control $(header asset Cache-Control), expected immutable"
[ "$(header asset X-Content-Type-Options)" = nosniff ] || fail "asset: missing security headers"

fetch healthz /healthz
expect_status healthz 200

[ "$failures" -eq 0 ] || { echo "$failures check(s) failed" >&2; exit 1; }
echo "smoke test passed against $base"
