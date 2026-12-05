#!/usr/bin/env bash
set -euo pipefail

bash .claude/verify-harness.sh

base=""
for ref in origin/staging origin/main; do
  if git rev-parse --verify --quiet "$ref" >/dev/null; then
    base=$(git merge-base "$ref" HEAD 2>/dev/null || true)
    [ -n "$base" ] && break
  fi
done
if [ -z "$base" ]; then
  base=$(git rev-parse --verify --quiet HEAD~1 || git hash-object -t tree /dev/null)
fi

# --diff-filter=d drops deleted files so tools never get a missing path.
changed=()
while IFS= read -r -d '' f; do
  changed+=("$f")
done < <(git diff --name-only -z --diff-filter=d "$base" HEAD)

if [ "${#changed[@]}" -eq 0 ]; then
  echo "pre-push: no changed files vs ${base:0:8}, running tsc only"
fi

lintable=()
related=()
for f in ${changed[@]+"${changed[@]}"}; do
  case "$f" in
    *.js | *.jsx | *.ts | *.tsx | *.mjs | *.cjs) lintable+=("$f") ;;
  esac
  case "$f" in
    src/* | test/* | e2e/*) ;;
    *) continue ;;
  esac
  case "$f" in
    *.ts | *.tsx | *.js | *.jsx | *.mjs) related+=("$f") ;;
  esac
done

if [ "${#changed[@]}" -gt 0 ]; then
  pnpm exec prettier --check --ignore-unknown "${changed[@]}"
fi
if [ "${#lintable[@]}" -gt 0 ]; then
  pnpm exec eslint --cache --cache-location node_modules/.cache/eslint/pre-push --no-warn-ignored "${lintable[@]}"
fi
pnpm exec tsc --noEmit
if [ "${#related[@]}" -gt 0 ]; then
  pnpm exec vitest related --run --passWithNoTests "${related[@]}"
fi
