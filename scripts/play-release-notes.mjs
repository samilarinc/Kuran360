#!/usr/bin/env node
// Sets the "What's new" text of a release already on a Google Play track (EAS Submit can't send it for Android).
//
//   node scripts/play-release-notes.mjs <versionCode> [track]      (track defaults to "alpha", the closed test)
//
// Reads release-notes/tr-TR.txt and release-notes/en-US.txt (each at most 500 characters) and uses the
// service account from credentials/play-service-account.json, the same one `eas submit --profile closed` uses.

import { createClient, readReleaseNotes } from './play-api.mjs';

const [versionCode, track = 'alpha'] = process.argv.slice(2);
if (!/^\d+$/.test(versionCode ?? '')) {
    console.error('Usage: node scripts/play-release-notes.mjs <versionCode> [track]');
    process.exit(1);
}

const notes = readReleaseNotes();
const { call } = await createClient();

const edit = await call('POST', '/edits', {});
const trackData = await call('GET', `/edits/${edit.id}/tracks/${track}`);
const release = trackData.releases?.find(item => item.versionCodes?.includes(versionCode));
if (!release) {
    throw new Error(`versionCode ${versionCode} isn't on the ${track} track yet (found: ${trackData.releases?.map(item => item.versionCodes?.join(',')).join(' / ') || 'none'})`);
}
release.releaseNotes = notes;
await call('PUT', `/edits/${edit.id}/tracks/${track}`, trackData);
// A draft release (e.g. while the app's first review is pending) can't be sent for review from the API
await call('POST', `/edits/${edit.id}:commit${release.status === 'draft' ? '?changesNotSentForReview=true' : ''}`);
console.log(`Release notes set for versionCode ${versionCode} on ${track} (${notes.map(note => note.language).join(', ')}).`);
