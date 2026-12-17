#!/usr/bin/env bash
# Measures how each layout diffs and merges. Writes results.txt next to this script.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
W=$(mktemp -d)
out="$HERE/results.txt"; : > "$out"
cd "$W"; git init -q -b main .; git config user.email lab@example.test; git config user.name lab
node "$HERE/gen.mjs" "$W" base; git add -A; git commit -qm base
echo "files: postman=1 ($(wc -c < postman/collection.json) bytes, $(wc -l < postman/collection.json) lines); per-endpoint yaml=$(find files -name '*.yaml' | wc -l) files" >> "$out"
for s in s1 s2 s4 s5; do
  git checkout -q -B "$s" main; node "$HERE/gen.mjs" "$W" "$s"; git add -A
  pm=$(git diff --cached --numstat -- postman | awk '{a+=$1;d+=$2} END{print a"+/"d"-"}')
  fl=$(git diff --cached --numstat -M -- files | awk '{a+=$1;d+=$2;n++} END{print a"+/"d"- in "n" file(s)"}')
  longest=$(git diff --cached -U0 -- postman | grep '^[+-] ' | awk '{ if (length>m) m=length } END{print m+0}')
  echo "$s postman: $pm (longest changed line ${longest} chars) | yaml: $fl" >> "$out"
  git diff --cached -U0 -- postman > "diff-$s-postman.txt"; git diff --cached -U0 -M -- files > "diff-$s-yaml.txt"
  cp "diff-$s-postman.txt" "diff-$s-yaml.txt" "$HERE/" ; git commit -qm "$s"
done
# Concurrent edits: A and B each add an endpoint to the same folder, then merge.
for layout in postman files; do
  git checkout -q -B "a-$layout" main; node "$HERE/gen.mjs" "$W" a; git add -A -- "$layout"; git commit -qm a; git checkout -q -- . ; git clean -qfd
  git checkout -q -B "b-$layout" main; node "$HERE/gen.mjs" "$W" b; git add -A -- "$layout"; git commit -qm b; git checkout -q -- . ; git clean -qfd
  if git merge -q --no-edit "a-$layout" >/dev/null 2>&1; then r=clean; else r="CONFLICT ($(git diff --name-only --diff-filter=U | wc -l) file)"; git merge --abort; fi
  echo "concurrent add, $layout: $r" >> "$out"
done
cat "$out"
