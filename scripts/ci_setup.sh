#!/bin/bash
# Turns the releases on GitHub on (.github/workflows/release.yml). Run it once, by hand: it hands GitHub the keys that
# publish the app. They go into the "production" environment, which only master can read.
# Turn the releases off again with: gh variable set RELEASES --body off
set -e
cd "$(dirname "$0")/.."

REPO="$(gh repo view --json nameWithOwner -q .nameWithOwner)"
TARGET="$(grep '^DEPLOY_TARGET=' .env | cut -d= -f2-)"
SERVER="${TARGET%%:*}"
FOLDER="${TARGET#*:}"
KEY="$(mktemp -d)"
trap 'rm -rf "$KEY"' EXIT
secret() { gh secret set "$1" --env production; }

echo "Expo token (expo.dev > Account settings > Access tokens), only needed for the AAB; it is not shown while you paste it."
echo "Press Enter to go on without it:"
read -rs EXPO_TOKEN

echo "Environment open to master only..."
gh api -X PUT "repos/$REPO/environments/production" --input - >/dev/null \
  <<< '{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}'
gh api -X POST "repos/$REPO/environments/production/deployment-branch-policies" -f name=master >/dev/null 2>&1 || true
gh api "repos/$REPO/environments/production/deployment-branch-policies" -q '.branch_policies[].name' | grep -qx master

echo "A new SSH key that can only write into $FOLDER on the server..."
ssh-keygen -q -t ed25519 -N '' -C kuran360-github -f "$KEY/id"
# A second run replaces the first run's key
ssh "$SERVER" "sed -i '/ kuran360-github\$/d' ~/.ssh/authorized_keys && cat >> ~/.ssh/authorized_keys" \
  <<< "restrict,command=\"rrsync -wo $FOLDER\" $(cat "$KEY/id.pub")"
echo ok > "$KEY/ci-check.txt"
rsync -e "ssh -i $KEY/id -o IdentitiesOnly=yes -o IdentityAgent=none" "$KEY/ci-check.txt" "$SERVER:/ci-check.txt"
ssh "$SERVER" "rm $FOLDER/ci-check.txt"

echo "Secrets..."
secret DEPLOY_SSH_KEY < "$KEY/id"
ssh-keygen -F "${SERVER#*@}" | grep -v '^#' | secret DEPLOY_KNOWN_HOSTS
{ grep -E '^(EXPO_PUBLIC_|APP_SCHEME=)' .env; echo "DEPLOY_TARGET=$SERVER:/"; } | secret APP_ENV
secret PLAY_SERVICE_ACCOUNT < credentials/play-service-account.json
if [[ -n "$EXPO_TOKEN" ]]; then
  printf '%s' "$EXPO_TOKEN" | secret EXPO_TOKEN
else
  echo "No Expo token: the AAB job fails until you run this again with one"
fi

gh variable set RELEASES --body on
echo "Done: the next push to master releases itself"
