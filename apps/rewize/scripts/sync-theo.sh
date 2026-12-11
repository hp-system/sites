#!/bin/sh
# sync-theo.sh <commit> [path to a clone of hp-system/ReWize-new-site]
# Copies Theo's site/ at <commit> into apps/rewize/theo/, unchanged, and writes THEO_COMMIT and theo.sha256.
# Theo keeps working in his repo (D-20261211-SS-1); this is the only way his files enter this repo.
# Never edit files under theo/: CI (scripts/check-theo.mjs) fails when they differ from theo.sha256.
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
commit=${1:?usage: sync-theo.sh <commit> [repo]}
repo=${2:-$here/../../../ReWize-new-site}
full=$(git -C "$repo" rev-parse --verify "$commit^{commit}")
rm -rf "$here/theo.new"; mkdir "$here/theo.new"
git -C "$repo" -c core.autocrlf=false archive "$full" site | tar -x -C "$here/theo.new" --strip-components=1
if [ -d "$here/theo" ]; then mv "$here/theo" "$here/theo.old_$(date +%Y%m%d%H%M%S)"; fi
mv "$here/theo.new" "$here/theo"
echo "$full" > "$here/THEO_COMMIT"
node "$here/scripts/check-theo.mjs" --write
echo "theo/ = ReWize-new-site $full ($(wc -l < "$here/theo.sha256") files)"
echo "Old copy kept as theo.old_* (ignored by git); remove it by archiving, never by deleting tracked files."
