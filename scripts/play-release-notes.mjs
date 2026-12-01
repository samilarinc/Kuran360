#!/usr/bin/env node
// Sets the "What's new" text of a release already on a Google Play track (EAS Submit can't send it for Android).
//
//   node scripts/play-release-notes.mjs <versionCode> [track]      (track defaults to "alpha", the closed test)
//
// Reads release-notes/tr-TR.txt and release-notes/en-US.txt (each at most 500 characters) and uses the
// service account from credentials/play-service-account.json, the same one `eas submit --profile closed` uses.

import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PACKAGE = 'com.kuran360';
const LANGUAGES = ['tr-TR', 'en-US'];
const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}`;

const [versionCode, track = 'alpha'] = process.argv.slice(2);
if (!/^\d+$/.test(versionCode ?? '')) {
    console.error('Usage: node scripts/play-release-notes.mjs <versionCode> [track]');
    process.exit(1);
}

const notes = LANGUAGES.map(language => {
    const text = readFileSync(join(ROOT, 'release-notes', `${language}.txt`), 'utf8').trim();
    if (!text) throw new Error(`release-notes/${language}.txt is empty`);
    if ([...text].length > 500) throw new Error(`release-notes/${language}.txt is over Play's 500-character limit (${[...text].length})`);
    return { language, text };
});

const base64url = input => Buffer.from(input).toString('base64url');

/** An OAuth token for the service account (JWT bearer grant, no extra packages needed). */
const getToken = async () => {
    const account = JSON.parse(readFileSync(join(ROOT, 'credentials', 'play-service-account.json'), 'utf8'));
    const now = Math.floor(Date.now() / 1000);
    const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claims = base64url(JSON.stringify({
        iss: account.client_email,
        scope: 'https://www.googleapis.com/auth/androidpublisher',
        aud: account.token_uri,
        iat: now,
        exp: now + 600,
    }));
    const signature = createSign('RSA-SHA256').update(`${header}.${claims}`).sign(account.private_key, 'base64url');
    const response = await fetch(account.token_uri, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
            assertion: `${header}.${claims}.${signature}`,
        }),
    });
    if (!response.ok) throw new Error(`Token request failed: ${response.status} ${await response.text()}`);
    return (await response.json()).access_token;
};

const token = await getToken();
const call = async (method, path, body) => {
    const response = await fetch(`${API}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${method} ${path} failed: ${response.status} ${await response.text()}`);
    return response.json();
};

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

console.log(`Release notes set for versionCode ${versionCode} on ${track} (${LANGUAGES.join(', ')}).`);
