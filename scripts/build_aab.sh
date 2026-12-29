#!/bin/bash

# Run from the project root regardless of where the script is called from
cd "$(dirname "$0")/.."

echo "Building Android App Bundle (AAB) for Release..."

# Google Play expects this app's original upload key, which lives in EAS's
# remote credential store (not the local kuran360-release.keystore, which
# was generated locally and does NOT match). `eas build --local` fetches the
# real signing key from EAS at build time, so this always produces an AAB
# Google Play will accept. Needs `eas login` as the project owner (msarinc).
OUTPUT_PATH="./builds/app-release.aab"

# The app imports the built shared library (msarinc-common/packages/*/dist), which is not in git
(cd msarinc-common && npm run build) || { echo "ERROR: msarinc-common build failed."; exit 1; }

# Build from the working tree instead of a git clone: a clone would miss the msarinc-common
# submodule's built files and .env (see .easignore for what is left out)
# EAS copies the project to a new random folder for every build and compiles everything again. A fixed folder and
# Gradle's build cache let it take over what didn't change (C++ too, when ccache is installed).
export EAS_LOCAL_BUILD_WORKINGDIR="$HOME/.cache/kuran360-aab"
export GRADLE_OPTS="$GRADLE_OPTS -Dorg.gradle.caching=true"
if command -v ccache > /dev/null; then
  export CMAKE_C_COMPILER_LAUNCHER=ccache CMAKE_CXX_COMPILER_LAUNCHER=ccache
fi
rm -rf "$EAS_LOCAL_BUILD_WORKINGDIR"  # left by an interrupted build; EAS wants it empty
EAS_NO_VCS=1 npx eas-cli build --platform android --profile production --local --non-interactive --output "$OUTPUT_PATH"

if [[ $? -eq 0 ]]; then
  # patches/expo-audio+1.1.1.patch must be in the build (notification previous/next, one media session
  # across verses). With ignore-scripts in ~/.npmrc the postinstall doesn't run; the
  # eas-build-post-install script in package.json applies it instead. Fail loudly if it still didn't.
  if ! unzip -p "$OUTPUT_PATH" 'base/dex/*.dex' | grep -a -q "lockScreenCommand"; then
    echo "ERROR: the AAB was built without patches/expo-audio+1.1.1.patch (stock expo-audio). Not uploading this."
    exit 1
  fi
  echo "----------------------------------------------------------"
  echo "SUCCESS: AAB file created at:"
  echo "$OUTPUT_PATH"
  echo "----------------------------------------------------------"
else
  echo "ERROR: Build failed."
  exit 1
fi
