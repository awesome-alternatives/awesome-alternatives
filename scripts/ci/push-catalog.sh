#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -lt 2 ]; then
  echo "usage: scripts/ci/push-catalog.sh <commit message> <command that writes the catalog>..." >&2
  exit 2
fi

message=$1
shift

git config user.name "awesome-alternatives-refresh[bot]"
git config user.email "333291533+awesome-alternatives-refresh[bot]@users.noreply.github.com"
unset GIT_COMMITTER_NAME GIT_COMMITTER_EMAIL
if [ "${GITHUB_ACTIONS:-}" = true ]; then
  gh auth setup-git
fi

for attempt in 1 2 3 4 5; do
  git fetch --quiet origin main
  git reset --quiet --hard origin/main
  "$@"
  git add generated/catalog.json generated/events.json README.md catalog data/tools
  if git diff --cached --quiet; then
    echo "catalog unchanged"
    exit 0
  fi
  if [ -s "${COMMIT_MESSAGE_FILE:-}" ]; then
    git commit --quiet -F "$COMMIT_MESSAGE_FILE"
  else
    git commit --quiet -m "$message"
  fi
  if [ "${GITHUB_ACTIONS:-}" = true ]; then
    git commit --quiet --amend -m "$(git log -1 --format=%B)"$'\n\n\nskip-checks: true' --cleanup=verbatim
  fi
  if git push --quiet origin HEAD:main; then
    if [ "${GITHUB_ACTIONS:-}" = true ]; then
      gh workflow run release.yml --ref main
    fi
    exit 0
  fi
  echo "main moved while committing, attempt $attempt, starting over from the new head"
done

echo "gave up after 5 attempts" >&2
exit 1
