#!/bin/bash
# Builds the Android TV release AAB (builds/tv-release.aab at the repo root).
#
# The TV app uses the phone app's EAS project and package (com.kuran360): the same upload key signs it, and
# appVersionSource "remote" hands out its versionCode from the phone's counter, so the two never collide in one Play listing.
# Needs `eas login` as the project owner (msarinc). Note: this bumps that shared versionCode counter.
set -euo pipefail
cd "$(dirname "$0")/../.."
OUTPUT_PATH="$PWD/builds/tv-release.aab"
mkdir -p builds

# The shared code imports the built msarinc-common packages, which are not in git
[[ -n "${SKIP_COMMON_BUILD:-}" ]] || (cd msarinc-common && npm run build)

# Built from git, not from the working tree: the TV app imports ../src and ../msarinc-common, so EAS has to archive
# the whole repository (EAS_NO_VCS would archive only tv/). Commit first; the built msarinc-common dist and
# tv/assets/quran.db are gitignored, so they are force-added (remote_tv_aab.sh does this in its throwaway repo).
cd tv
EXPO_TV=1 npx eas-cli build --platform android --profile production --local --non-interactive --output "$OUTPUT_PATH"
echo "AAB: $OUTPUT_PATH"
