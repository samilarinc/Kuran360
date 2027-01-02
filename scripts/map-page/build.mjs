/**
 * Bundles Leaflet, protomaps-leaflet, pmtiles and page.js into src/components/LeafletMap/engine.json, the script and
 * the styles of the map page. They are kept in the app rather than fetched, so that the map also opens without internet.
 * The libraries live in scripts/.cache, apart from the app's own packages.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const cache = join(here, '..', '.cache', 'map-page');
const target = join(here, '..', '..', 'src', 'components', 'LeafletMap', 'engine.json');

mkdirSync(cache, { recursive: true });
const lock = readFileSync(join(here, 'package-lock.json'), 'utf8');
const cachedLock = join(cache, 'package-lock.json');
if (!existsSync(join(cache, 'node_modules')) || !existsSync(cachedLock) || readFileSync(cachedLock, 'utf8') !== lock) {
    for (const file of ['package.json', 'package-lock.json']) copyFileSync(join(here, file), join(cache, file));
    execFileSync('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: cache, stdio: 'inherit' });
}

const { build } = createRequire(join(cache, 'package.json'))('esbuild');
const { outputFiles } = await build({
    entryPoints: [join(here, 'page.js')],
    bundle: true,
    minify: true,
    write: false,
    format: 'iife',
    // The WebView of the oldest Android the app runs on may never have been updated
    target: 'es2015',
    legalComments: 'none',
    charset: 'ascii',
    nodePaths: [join(cache, 'node_modules')],
});
const css = readFileSync(join(cache, 'node_modules', 'leaflet', 'dist', 'leaflet.css'), 'utf8')
    // The pictures belong to the layer switch and the marker pin, which the page doesn't use
    .replace(/background-image:\s*url\([^)]*\);?/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .trim();
// Inside a page, "</script" would end the script
const script = outputFiles[0].text.replace(/<\/script/gi, '<\\/script').trim();
writeFileSync(target, `${JSON.stringify({ script, css })}\n`);
console.log(`engine.json: script ${(script.length / 1000).toFixed(0)} KB, styles ${(css.length / 1000).toFixed(0)} KB`);
