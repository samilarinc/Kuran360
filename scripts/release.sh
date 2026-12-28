#!/bin/bash
# Releases master from this computer, for a push with [skip ci] in its message: the site, the over-the-air update and,
# when its version is new, the desktop app.
#   --no-ota   leaves the over-the-air update out (native parts changed)
#   --aab      also builds the AAB and sends it to Google Play
set -e
cd "$(dirname "$0")/.."

OTA=1; AAB=0
for arg in "$@"; do
  case "$arg" in
    --no-ota) OTA=0 ;;
    --aab) AAB=1 ;;
    *) echo "Usage: scripts/release.sh [--no-ota] [--aab]"; exit 1 ;;
  esac
done

git fetch -q origin
if [[ "$(git rev-parse HEAD)" != "$(git rev-parse origin/master)" || -n "$(git status --porcelain --untracked-files=no)" ]]; then
  echo "Only a clean, pushed master is released"
  exit 1
fi

scripts/deploy.sh prod
if [[ "$OTA" = 1 ]]; then
  node scripts/publish_ota.mjs --platform android --live --skip-tests
  node scripts/publish_ota.mjs --platform ios --live --skip-tests
fi
if ! gh release view "desktop-v$(node -p "require('./desktop/package.json').version")" >/dev/null 2>&1; then
  scripts/build_desktop.sh
  scripts/release_desktop.sh builds/desktop
fi
if [[ "$AAB" = 1 ]]; then
  scripts/build_aab.sh
  node scripts/play-publish.mjs
fi
