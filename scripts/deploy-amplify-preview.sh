#!/usr/bin/env bash
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"
aws amplifygen3 app list >/dev/null
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
git ls-files -z |
  while IFS= read -r -d '' file; do
    if [[ -f "$file" ]]; then printf '%s\0' "$file"; fi
  done | tar -cf - --null -T - | tar -xf - -C "$stage"
cd "$stage"
aws amplifygen3 deploy --env preview
