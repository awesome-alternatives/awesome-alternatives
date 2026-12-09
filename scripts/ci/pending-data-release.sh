#!/usr/bin/env bash
set -euo pipefail

tag=$(git describe --tags --abbrev=0 --match 'site-v*')
if [ -n "$(git log -1 --grep='^chore(catalog)' --format=%h "$tag..HEAD")" ]; then
  echo true
else
  echo false
fi
