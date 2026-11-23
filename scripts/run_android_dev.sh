#!/bin/bash
# Build the "Kuran360 Dev" app (package com.kuran360.dev), install it on the connected device next to
# the Play Store one and launch it. A release build (bundled JS, no Metro) signed with the debug key.
# android/ is regenerated for the dev package; run `npx expo prebuild --platform android --clean`
# (or scripts/build_apk.sh, which prebuilds) before building the real app again.
set -e
cd "$(dirname "$0")/.."

APP_VARIANT=dev npx expo prebuild --platform android --no-install --clean
(cd android && ./gradlew assembleRelease --no-daemon \
  -PMYAPP_RELEASE_STORE_FILE="$PWD/app/debug.keystore" \
  -PMYAPP_RELEASE_STORE_PASSWORD=android \
  -PMYAPP_RELEASE_KEY_ALIAS=androiddebugkey \
  -PMYAPP_RELEASE_KEY_PASSWORD=android)
adb install -r ./android/app/build/outputs/apk/release/app-release.apk
adb shell monkey -p com.kuran360.dev -c android.intent.category.LAUNCHER 1 > /dev/null
