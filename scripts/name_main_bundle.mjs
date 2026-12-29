#!/usr/bin/env node
// Names the built site's main script by its content. Metro takes the name before it writes the lazy chunks' names into
// the script, so a change in a chunk alone (e.g. topicTags.json) keeps the old name, and the caches keep the old script.
//
//   node scripts/name_main_bundle.mjs [site folder, default dist]
import { createHash } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const site = process.argv[2] ?? 'dist';
const page = join(site, 'index.html');
const html = readFileSync(page, 'utf8');
const names = [...new Set(html.match(/index-[0-9a-f]{32}\.js/g))];
if (names.length !== 1) throw new Error(`Expected one main script in index.html, found ${names.length}`);

const folder = join(site, '_expo/static/js/web');
const hash = createHash('md5').update(readFileSync(join(folder, names[0]))).digest('hex');
const name = `index-${hash}.js`;
renameSync(join(folder, names[0]), join(folder, name));
writeFileSync(page, html.replaceAll(names[0], name));
console.log(`Main script: ${name}`);
