#!/bin/bash
# Builds the desktop installers for Windows and Linux into builds/desktop, in the electron-builder image, which has
# the wine that the Windows installer needs.
set -e
cd "$(dirname "$0")/.."
mkdir -p builds/desktop
docker run --rm -v "$PWD/desktop:/project/desktop" -v /project/desktop/node_modules -v "$PWD/builds:/project/builds" \
  -v kuran360-desktop-cache:/root/.cache -w /project/desktop -e HOST_IDS="$(id -u):$(id -g)" electronuserland/builder:22-wine \
  bash -c 'trap "chown -R $HOST_IDS /project/builds/desktop" EXIT; npm ci --no-audit --no-fund && npm run build -- --linux --win'
