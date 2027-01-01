#!/bin/sh
set -eu

previous=${1:?usage: carry-assets.sh <previous-nginx-dir> <dist-dir> <manifest>}
dist=${2:?}
manifest=${3:?}
retention_days=7

find "$dist/_astro" -type f -exec touch {} +
(cd "$dist/_astro" && find . -type f) > "$manifest"
[ -d "$previous/html/_astro" ] || exit 0

carried=$(mktemp -d)
trap 'rm -rf "$carried"' EXIT
cp -a "$previous/html/_astro/." "$carried/"

if [ -f "$previous/shipped-assets.txt" ]; then
  while IFS= read -r asset; do
    if [ -f "$carried/$asset" ]; then touch "$carried/$asset"; fi
  done < "$previous/shipped-assets.txt"
fi

find "$carried" -type f -mtime +"$((retention_days - 1))" -delete
cp -an "$carried/." "$dist/_astro/"
