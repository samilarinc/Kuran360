#!/usr/bin/env node
// Reads the app's bug reports from Firestore with the Firebase CLI's login (`firebase login`). It never writes.
//
//   node scripts/bug_reports.mjs            the open reports, newest first
//   node scripts/bug_reports.mjs --all      the resolved ones too
//   node scripts/bug_reports.mjs <id>       one report with its settings and logs
//
// The sender's name, email and uid are never requested.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const ROOT = 'projects/kuran-360/databases/(default)/documents';
const CLI_CONFIG = join(homedir(), '.config', 'configstore', 'firebase-tools.json');
const SUMMARY = ['message', 'screen', 'platform', 'osVersion', 'deviceModel', 'appVersion', 'language', 'status', 'createdAt', 'resolutionNote'];
const DETAILS = [...SUMMARY, 'settings', 'logs'];

const readTokens = () => JSON.parse(readFileSync(CLI_CONFIG, 'utf8')).tokens || {};

const getToken = () => {
    let tokens = readTokens();
    if (!tokens.access_token || (tokens.expires_at || 0) < Date.now() + 60_000) {
        // Any command that calls the API makes the CLI renew its token
        execFileSync('firebase', ['projects:list', '--json'], { stdio: 'ignore', timeout: 30_000 });
        tokens = readTokens();
    }
    return tokens.access_token;
};

const call = async (path, body) => {
    const response = await fetch(`https://firestore.googleapis.com/v1/${path}`, {
        method: body ? 'POST' : 'GET',
        body: body && JSON.stringify(body),
        headers: { Authorization: `Bearer ${getToken()}`, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`Firestore ${response.status}: ${(await response.text()).slice(0, 500)}`);
    return response.json();
};

const toReport = ({ name, fields = {} }) => ({
    id: name.split('/').pop(),
    ...Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, Object.values(value)[0]])),
});

const print = (report) => {
    const date = new Date(Number(report.createdAt)).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' });
    console.log(`\n## ${report.id} · ${report.status} · ${date}`);
    console.log([report.screen, report.platform, report.osVersion, report.deviceModel, report.appVersion, report.language].filter(Boolean).join(' · '));
    console.log(report.message);
    if (report.resolutionNote) console.log(`Resolution: ${report.resolutionNote}`);
    if (report.settings) console.log(`\nSettings: ${report.settings}`);
    if (report.logs) console.log(`\nLogs:\n${report.logs}`);
};

const args = process.argv.slice(2);
const id = args.find((arg) => !arg.startsWith('--'));

if (id) {
    const mask = DETAILS.map((field) => `mask.fieldPaths=${field}`).join('&');
    print(toReport(await call(`${ROOT}/bugReports/${encodeURIComponent(id)}?${mask}`)));
} else {
    const rows = await call(`${ROOT}:runQuery`, {
        structuredQuery: {
            from: [{ collectionId: 'bugReports' }],
            select: { fields: SUMMARY.map((fieldPath) => ({ fieldPath })) },
            orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }],
        },
    });
    const reports = rows.filter((row) => row.document).map((row) => toReport(row.document));
    const open = reports.filter((report) => report.status !== 'resolved');
    console.log(`${reports.length} reports, ${open.length} open`);
    (args.includes('--all') ? reports : open).forEach(print);
}
