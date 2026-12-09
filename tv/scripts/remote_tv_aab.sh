#!/bin/bash
# Builds the TV AAB on yelbegen (same pattern as ~/.local/bin/kuran360-remote-aab for the phone) and copies it to builds/tv-release.aab.
set -euo pipefail
cd "$(dirname "$0")/../.."
host=yelbegen
remote_dir=android-build/src/kuran360

echo ">> syncing to $host:$remote_dir"
ssh "$host" "mkdir -p $remote_dir"
rsync -az --delete --chmod=go-rwx \
  --exclude node_modules/ --exclude /android/ --exclude /ios/ --exclude /builds/ --exclude /dist/ \
  --exclude .expo/ --exclude /.git/ --exclude /.claude/ --exclude /credentials/ --exclude /scripts/.cache/ \
  --exclude /test-results/ --exclude '__pycache__/' --exclude '.venv/' --exclude 'msarinc-common/.git' \
  --exclude /tv/android/ --exclude /tv/ios/ --exclude /tv/assets/quran.db \
  ./ "$host:$remote_dir/"
# The bundled verse database is built locally (needs public/allVerses.json), then copied
rsync -az tv/assets/quran.db "$host:$remote_dir/tv/assets/quran.db"

echo ">> lending the Expo session"
ssh "$host" '[ -f ~/.expo/state.json.bak ] || mv ~/.expo/state.json ~/.expo/state.json.bak'
scp -q ~/.expo/state.json "$host:.expo/state.json"

echo ">> building on $host"
ssh "$host" bash -s -- "$remote_dir" <<'REMOTE'
set -euo pipefail
. ~/android-build/env.sh
cd "$1"
trap 'rm -f .env; mv -f ~/.expo/state.json.bak ~/.expo/state.json' EXIT
export npm_config_ignore_scripts=true
(cd msarinc-common && npm ci --no-audit --no-fund)
(cd tv && npm ci --no-audit --no-fund --legacy-peer-deps)
(cd msarinc-common && npm run build)
# A throwaway repository so EAS archives the whole tree (it has no .git here); gitignored build inputs are force-added
# The phone's .easignore leaves tv/ out of its builds; the TV build needs it
sed -i '/^\/tv$/d' .easignore
rm -rf .git
git init -q
git config user.email build@localhost
git config user.name build
git add -A
git add -f msarinc-common/packages/*/dist tv/assets/quran.db
git commit -q -m "tv build"
SKIP_COMMON_BUILD=1 nice -n 19 ionice -c3 bash tv/scripts/build_tv_aab.sh
REMOTE

echo ">> fetching the AAB"
mkdir -p builds
rsync -az "$host:$remote_dir/builds/tv-release.aab" builds/tv-release.aab
ls -la builds/tv-release.aab
