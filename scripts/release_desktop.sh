#!/bin/bash
# Publishes the desktop installers in a folder as the GitHub release the site's download links point to
# (src/utils/desktopApp.ts) and installed apps update from (latest*.yml), unless this version of desktop/package.json is already out.
#   scripts/release_desktop.sh <folder>
set -e
cd "$(dirname "$0")/.."
FILES="$(cd "${1:?folder with the installers}" && pwd)"
VERSION="$(node -p "require('./desktop/package.json').version")"
TAG="desktop-v$VERSION"

if gh release view "$TAG" >/dev/null 2>&1; then
  echo "Desktop $VERSION is already released; a new one needs a new version in desktop/package.json"
  exit 0
fi
gh release create "$TAG" --target "$(git rev-parse HEAD)" --title "Kuran360 Masaüstü $VERSION" --notes "Windows ve Linux için Kuran360." \
  "$FILES/Kuran360-Setup.exe" "$FILES/Kuran360.deb" "$FILES/Kuran360.AppImage" "$FILES/latest.yml" "$FILES/latest-linux.yml"
