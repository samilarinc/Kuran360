#!/bin/bash
# What a push to master releases, as name=value lines for .github/workflows/release.yml.
#   BEFORE   the commit master was on before the push
#   WHAT     a run started by hand: web-and-ota, aab-build-only or aab-publish
set -e
cd "$(dirname "$0")/.."

plan() { printf 'web=%s\nota=%s\naab=%s\n' "$1" "$2" "$3"; exit 0; }

case "$WHAT" in
  web-and-ota) plan true true none ;;
  aab-build-only) plan false false build ;;
  aab-publish) plan false false publish ;;
esac

if ! git cat-file -e "$BEFORE^{commit}" 2>/dev/null; then
  echo "::warning::The commit before this push is unknown, so only the site goes out" >&2
  plan true false none
fi

version() { git show "$1:app.config.js" | grep -m1 -E '^\s+version:'; }
changed() { ! git diff --quiet "$BEFORE" HEAD -- "$@"; }

if [[ "$(version "$BEFORE")" != "$(version HEAD)" ]]; then
  if ! changed release-notes; then
    echo "::error::The version changed but release-notes/ did not; Google Play would show the old notes" >&2
    exit 1
  fi
  plan true false publish
fi

if ! changed . ':!desktop' ':!docs' ':!tv' ':!.github' ':!scripts' ':!*.md'; then plan false false none; fi

# JavaScript written for a new native part could crash the builds people have, so a person decides
if changed modules targets patches package.json app.config.js; then
  echo "::warning::Native parts changed: the site goes out, the over-the-air update does not. If the JavaScript also works on the released builds, run this workflow by hand with web-and-ota" >&2
  plan true false none
fi
plan true true none
