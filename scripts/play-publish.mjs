#!/usr/bin/env node
// Uploads an AAB straight to a Google Play track with the release notes and sends it for review, without
// `eas submit` (which hung for over an hour on the first production release).
//
//   node scripts/play-publish.mjs [aab] [track]      (defaults: builds/app-release.aab, production)
//
// The release is rolled out to everyone once Play approves it. Release notes come from release-notes/*.txt.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, UPLOAD_API, createClient, readReleaseNotes } from './play-api.mjs';

const [aabPath = join(ROOT, 'builds', 'app-release.aab'), track = 'production'] = process.argv.slice(2);

const notes = readReleaseNotes();
const { token, call } = await createClient();

const edit = await call('POST', '/edits', {});
console.log(`Uploading ${aabPath} ...`);
const upload = await fetch(`${UPLOAD_API}/edits/${edit.id}/bundles?uploadType=media`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/octet-stream' },
    body: readFileSync(aabPath),
});
if (!upload.ok) throw new Error(`Bundle upload failed: ${upload.status} ${await upload.text()}`);
const { versionCode } = await upload.json();
console.log(`Uploaded versionCode ${versionCode}.`);

await call('PUT', `/edits/${edit.id}/tracks/${track}`, {
    track,
    releases: [{ versionCodes: [String(versionCode)], status: 'completed', releaseNotes: notes }],
});
await call('POST', `/edits/${edit.id}:commit`);
console.log(`versionCode ${versionCode} is on ${track} and sent for review.`);
