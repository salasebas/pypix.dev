#!/usr/bin/env bash
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"
aws amplifygen3 app list >/dev/null
node --experimental-transform-types ./lunaria/lunaria.ts
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
git ls-files -z |
  while IFS= read -r -d '' file; do
    if [[ -f "$file" ]]; then printf '%s\0' "$file"; fi
  done | tar -cf - --null -T - | tar -xf - -C "$stage"
cp amplify.jsonc "$stage/"
mkdir -p "$stage/dist"
cp -R dist/lunaria "$stage/dist/"
cd "$stage"
printf '\n!/dist/\n!/dist/lunaria/\n!/dist/lunaria/**\n' >> .gitignore
aws amplifygen3 deploy --env preview
