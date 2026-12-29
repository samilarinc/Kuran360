#!/bin/bash
# Build the "Kuran360 Dev" app (package com.kuran360.dev), install it on the connected device next to
# the Play Store one and launch it. A release build (bundled JS, no Metro) signed with the debug key.
# android/ and its build output are kept, so only what changed is built again. Always run it in the same folder.
# Before building the real app in that folder: `npx expo prebuild --platform android --clean`.
set -e
cd "$(dirname "$0")/.."

# android/ left by a build of the real app can't be turned into the dev one in place
grep -qs "applicationId 'com.kuran360.dev'" android/app/build.gradle || CLEAN=--clean
APP_VARIANT=dev npx expo prebuild --platform android --no-install $CLEAN

# Only for the connected device's processor
ABI=$(adb shell getprop ro.product.cpu.abi | tr -d '\r')
(cd android && APP_VARIANT=dev nice -n 19 ionice -c3 taskset -c 0-4 ./gradlew assembleRelease --no-daemon --build-cache \
  -PreactNativeArchitectures="${ABI:?no device}" \
  -PMYAPP_RELEASE_STORE_FILE="$PWD/app/debug.keystore" \
  -PMYAPP_RELEASE_STORE_PASSWORD=android \
  -PMYAPP_RELEASE_KEY_ALIAS=androiddebugkey \
  -PMYAPP_RELEASE_KEY_PASSWORD=android)
adb install -r ./android/app/build/outputs/apk/release/app-release.apk
adb shell monkey -p com.kuran360.dev -c android.intent.category.LAUNCHER 1 > /dev/null
