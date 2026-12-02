// Google Play Developer API helpers shared by the play-*.mjs scripts: an OAuth token for the service account in
// credentials/play-service-account.json (the one `eas submit` uses) and the release notes in release-notes/.

import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PACKAGE = 'com.kuran360';
const LANGUAGES = ['tr-TR', 'en-US'];
export const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}`;
export const UPLOAD_API = `https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/${PACKAGE}`;

/** release-notes/<language>.txt for each language, checked against Play's 500-character limit. */
export const readReleaseNotes = () =>
    LANGUAGES.map(language => {
        const text = readFileSync(join(ROOT, 'release-notes', `${language}.txt`), 'utf8').trim();
        if (!text) throw new Error(`release-notes/${language}.txt is empty`);
        if ([...text].length > 500) throw new Error(`release-notes/${language}.txt is over Play's 500-character limit (${[...text].length})`);
        return { language, text };
    });

const base64url = input => Buffer.from(input).toString('base64url');

/** An OAuth token for the service account (JWT bearer grant, no extra packages needed). */
export const getToken = async () => {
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

/** A JSON caller for the API, authorized with a fresh token. */
export const createClient = async () => {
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
    return { token, call };
};
