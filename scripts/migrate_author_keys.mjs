#!/usr/bin/env node
// One-off (December 2026): takes the authors' uids and photos out of public Firestore documents.
//
//   FIRESTORE_TOKEN=<OAuth access token of a project owner> node scripts/migrate_author_keys.mjs [--apply]
//
// Without --apply it only counts. Şadırvans get an authorKey in place of creatorId and a private/owner document,
// mosque comments move from comments/{uid} to a random id that the author's rating names, reports follow them, and
// forum threads and posts lose authorPhotoURL. Deploy the matching firestore.rules first: they refuse new documents in
// the old shape, so one run gets everything. Running it again is harmless. Everything it changes is saved in builds/ first.
import { randomInt } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';

const HOST = process.env.FIRESTORE_HOST || 'https://firestore.googleapis.com';
const PROJECT = process.env.FIRESTORE_PROJECT || 'kuran-360';
const TOKEN = process.env.FIRESTORE_TOKEN;
const APPLY = process.argv.includes('--apply');
if (!TOKEN) {
    console.error('FIRESTORE_TOKEN is not set.');
    process.exit(1);
}

const ROOT = `projects/${PROJECT}/databases/(default)/documents`;

const call = async (path, options = {}) => {
    const response = await fetch(`${HOST}/v1/${path}`, {
        ...options,
        headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
    return response.json();
};

const list = async (path) => {
    const found = [];
    let pageToken = '';
    do {
        const page = await call(`${ROOT}/${path}?pageSize=300${pageToken && `&pageToken=${encodeURIComponent(pageToken)}`}`);
        found.push(...(page.documents || []));
        pageToken = page.nextPageToken || '';
    } while (pageToken);
    return found;
};

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const randomId = () => Array.from({ length: 20 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
const idOf = (d) => d.name.split('/').pop();
const string = (d, field) => (d.fields[field] ? d.fields[field].stringValue : undefined);
const text = (value) => ({ stringValue: value });
const unchanged = (d) => ({ currentDocument: { updateTime: d.updateTime } });

const [sadirvans, mosques, threads, posts, reports, keyDocs] = await Promise.all(
    ['sadirvans', 'mosqueReviews', 'threads', 'posts', 'contentReports', 'authorKeys'].map(list),
);
const keys = new Map(keyDocs.map((d) => [idOf(d), { sadirvan: d.fields.sadirvan.stringValue, mosque: d.fields.mosque.stringValue }]));
const newKeys = new Set();
const keysOf = (uid) => {
    if (!keys.has(uid)) {
        keys.set(uid, { sadirvan: randomId(), mosque: randomId() });
        newKeys.add(uid);
    }
    return keys.get(uid);
};

/** Each entry is written as one atomic commit */
const commits = [];
const backup = [];
const counts = { sadirvans: 0, comments: 0, commentsWithoutRating: 0, photos: 0, reports: 0 };
const sadirvanKey = new Map();
const movedComment = new Map();

for (const d of sadirvans) {
    if (!d.fields.creatorId) continue;
    const uid = d.fields.creatorId.stringValue || '';
    const key = uid ? keysOf(uid).sadirvan : '';
    counts.sadirvans++;
    backup.push(d);
    sadirvanKey.set(idOf(d), key);
    commits.push([
        { update: { name: d.name, fields: { authorKey: text(key) } }, updateMask: { fieldPaths: ['authorKey', 'creatorId'] }, ...unchanged(d) },
        ...(uid ? [{ update: { name: `${d.name}/private/owner`, fields: { uid: text(uid) } } }] : []),
    ]);
}

for (const mosque of mosques) {
    const path = `mosqueReviews/${idOf(mosque)}`;
    const [comments, ratings] = await Promise.all([list(`${path}/comments`), list(`${path}/ratings`)]);
    for (const d of comments) {
        if (d.fields.authorKey) continue;
        const uid = idOf(d);
        const id = randomId();
        const authorKey = keysOf(uid).mosque;
        const rating = ratings.find((r) => idOf(r) === uid);
        counts.comments++;
        if (!rating) counts.commentsWithoutRating++;
        backup.push(d);
        movedComment.set(`${idOf(mosque)}/${uid}`, { targetId: `${idOf(mosque)}/${id}`, authorKey });
        commits.push([
            { update: { name: `${mosque.name}/comments/${id}`, fields: { ...d.fields, authorKey: text(authorKey) } } },
            { delete: d.name, ...unchanged(d) },
            ...(rating ? [{ update: { name: rating.name, fields: { commentId: text(id) } }, updateMask: { fieldPaths: ['commentId'] }, ...unchanged(rating) }] : []),
        ]);
    }
}

for (const d of [...threads, ...posts]) {
    if (!d.fields.authorPhotoURL) continue;
    counts.photos++;
    backup.push(d);
    commits.push([{ update: { name: d.name, fields: {} }, updateMask: { fieldPaths: ['authorPhotoURL'] }, ...unchanged(d) }]);
}

for (const d of reports) {
    const targetId = string(d, 'targetId');
    const moved = string(d, 'type') === 'mosqueComment' && movedComment.get(targetId);
    const key = string(d, 'type') === 'sadirvan' && sadirvanKey.get(targetId);
    if (!moved && !key) continue;
    // A report that named the wrong owner must keep naming the wrong one, or the admin would no longer be warned
    const owner = string(d, 'ownerId');
    const actual = moved ? targetId.split('/')[1] : sadirvans.find((s) => idOf(s) === targetId).fields.creatorId.stringValue;
    const fields = {
        ...(moved && { targetId: text(moved.targetId) }),
        ...(owner === actual && { ownerId: text(moved ? moved.authorKey : key) }),
    };
    if (!Object.keys(fields).length) continue;
    counts.reports++;
    backup.push(d);
    commits.push([{ update: { name: d.name, fields }, updateMask: { fieldPaths: Object.keys(fields) }, ...unchanged(d) }]);
}

console.log({ ...counts, newKeys: newKeys.size });
if (!APPLY || !commits.length) process.exit(0);

mkdirSync('builds', { recursive: true });
const file = `builds/author-keys-backup-${Date.now()}.json`;
writeFileSync(file, JSON.stringify(backup), { mode: 0o600 });
console.log(`Backup: ${file}`);

// Keys first: what follows refers to them, and a second run must find the same ones
commits.unshift(...[...newKeys].map((uid) => [{
    update: { name: `${ROOT}/authorKeys/${uid}`, fields: { sadirvan: text(keys.get(uid).sadirvan), mosque: text(keys.get(uid).mosque) } },
    currentDocument: { exists: false },
}]));

let failed = 0;
for (const writes of commits) {
    try {
        await call(`${ROOT}:commit`, { method: 'POST', body: JSON.stringify({ writes }) });
    } catch (error) {
        failed++;
        console.error(`Failed: ${(writes[0].update || writes[1].update).name.split('/documents/')[1].split('/')[0]}`, error.message.slice(0, 200));
    }
}
console.log(`${commits.length - failed} of ${commits.length} commits written${failed ? '; run it again for the rest' : ''}`);
process.exit(failed ? 1 : 0);
