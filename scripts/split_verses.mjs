#!/usr/bin/env node
// Splits the built site's allVerses.json into small files for the phone app: the whole file (88 MB) doesn't fit into
// the memory Android gives an app on many phones. The number of parts and the version come from quranData.ts.
//
//   node scripts/split_verses.mjs [site folder, default dist]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = process.argv[2] ?? 'dist';
const source = readFileSync(fileURLToPath(new URL('../src/data/quranData.ts', import.meta.url)), 'utf8');
const version = /CURRENT_VERSION = '([\d.]+)'/.exec(source)?.[1];
const parts = Number(/VERSE_PARTS = (\d+)/.exec(source)?.[1]);
if (!version || !parts) throw new Error('CURRENT_VERSION or VERSE_PARTS not found in quranData.ts');

const verses = Object.values(JSON.parse(readFileSync(join(site, 'allVerses.json'), 'utf8')));
if (verses.length !== 6236) throw new Error(`allVerses.json has ${verses.length} verses`);
const folder = join(site, 'verses', version);
mkdirSync(folder, { recursive: true });
const size = Math.ceil(verses.length / parts);
for (let i = 0; i < parts; i++) {
    writeFileSync(join(folder, `${i}.json`), JSON.stringify(verses.slice(i * size, (i + 1) * size)));
}
console.log(`Wrote ${parts} verse files to ${folder}`);
