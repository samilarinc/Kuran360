# Over-the-air updates

The store apps (Android from versionCode 40, iOS from the next build) carry `expo-updates`. On every launch they ask
`https://kuran360.com/ota/manifest` for a newer JavaScript bundle, download it in the background and run it from the
next launch. If there is nothing new or the server can't be reached, the app runs what it already has.

Only JavaScript and assets travel this way. Native changes (a new native module, permissions, `app.config.js` native
settings, widgets, an SDK upgrade) still need an AAB or iOS build.

## Publishing

```bash
node scripts/publish_ota.mjs                    # Android, from a clean, committed working tree
node scripts/publish_ota.mjs --platform all     # Android and iOS
node scripts/publish_ota.mjs --dry-run --allow-dirty --skip-tests   # build the files only, upload nothing
```

The script runs the typecheck and unit tests, exports the bundle per platform, writes a manifest and rsyncs it to
`ota/` on the web server (`DEPLOY_TARGET` in `.env`). Use node 22 (`~/.nvm/versions/node/v22.14.0/bin/node`).

## Runtime version

`runtimeVersion` uses the fingerprint policy: a hash of everything native (native dependencies, config plugins,
`app.config.js`, patches). The script computes it the same way the build does and publishes under
`ota/<runtime version>/<platform>/manifest.json`, so an update reaches only binaries built from the same native
code. After a native change, publishing goes to a new runtime version that no installed app asks for until the new
build is out; older builds simply stop getting updates.

Check a build's runtime version against the local one before relying on OTA for it:

```bash
npx expo-updates runtimeversion:resolve --platform android | head -c 80
unzip -p builds/app-release.aab base/manifest/AndroidManifest.xml | strings | grep -A1 RUNTIME_VERSION
```

## Server (nginx, once)

Inside the `server` block of `/etc/nginx/sites-available/quran`, before the SPA fallback:

```nginx
# expo-updates: pick the manifest by the headers the app sends (docs/ota-updates.md)
location = /ota/manifest {
    if ($http_expo_platform !~ ^(android|ios)$) { return 400; }
    if ($http_expo_runtime_version !~ ^[A-Za-z0-9][A-Za-z0-9._-]*$) { return 400; }
    add_header expo-protocol-version 1 always;
    add_header expo-sfv-version 0 always;
    add_header Cache-Control "private, max-age=0" always;
    default_type application/json;
    # 204 = no update for this runtime version
    try_files /ota/$http_expo_runtime_version/$http_expo_platform/manifest.json =204;
}
location /ota/assets/ {
    add_header Cache-Control "public, max-age=31536000, immutable";
    try_files $uri =404;
}
```

Then `sudo nginx -t && sudo systemctl reload nginx`. Test it:

```bash
curl -si https://kuran360.com/ota/manifest -H 'expo-platform: android' -H "expo-runtime-version: <runtime version>" | head -20
```

Every runtime's manifest is served from the same URL, and nginx makes the ETag from the file's time and size. Two
manifests with the same time and size look the same to a phone that moved to a newer store build: it gets 304 and keeps
its old build's manifest ("Check for updates" downloads and restarts, but nothing changes). The app also
can't store two updates with the same `createdAt`. The script gives each manifest its own time for both, a second
apart; keep them different when changing the files by hand.

## Rolling back

Publish again from the earlier commit (`git switch --detach <commit>` in a worktree, then the script). Phones move to
whatever manifest is newest for their runtime version.

## Store builds in "Check for updates"

An update only reaches builds with the same runtime version, so a phone on an older native build needs the store.
The settings' "Check for updates" reads `public/app-versions.json` from kuran360.com: per platform, the runtime
versions released to the store, oldest first. When the phone's runtime is in the list but not last, the row says a new
version is in the store and opens it. A runtime missing from the list is treated as newer and never asked to update.

Once Play approves a new AAB whose runtime version changed, append its runtime (`npx expo-fingerprint fingerprint:generate`
hash, or the folder name `scripts/publish_ota.mjs` uploads to) to `android.runtimes` and deploy the web site.
