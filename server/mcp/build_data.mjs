#!/usr/bin/env node
/**
 * Writes the MCP server's data folder from the app's own modules, texts and data files:
 *
 *   node server/mcp/build_data.mjs <output folder> [public folder, default public/]
 *
 * build_data.ts is bundled first. Packages (react-native, expo...) are replaced by an empty stand-in: the modules it
 * takes data from import them, but nothing it calls uses them.
 */
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const [out, publicFolder = join(root, 'public')] = process.argv.slice(2);
if (!out) throw new Error('Usage: build_data.mjs <output folder> [public folder]');

const STAND_IN = `
const any = new Proxy(function () {}, {
    get: (_, key) => (key === Symbol.toPrimitive ? () => 'stand-in' : key === 'then' ? undefined : any),
    apply: () => any,
    construct: () => any,
});
// esbuild's import helper copies own properties only, but keeps the prototype
module.exports = Object.create(any);`;

const standIns = {
    name: 'stand-ins',
    setup(bundle) {
        bundle.onResolve({ filter: /^[^./]/ }, ({ path, kind }) => {
            if (kind === 'entry-point' || path.startsWith('@/') || path.startsWith('node:')) return undefined;
            return { path, namespace: 'stand-in' };
        });
        bundle.onLoad({ filter: /.*/, namespace: 'stand-in' }, () => ({ contents: STAND_IN, loader: 'js' }));
    },
};

const folder = mkdtempSync(join(tmpdir(), 'kuran360-mcp-'));
try {
    const outfile = join(folder, 'build_data.mjs');
    await build({
        entryPoints: [join(here, 'build_data.ts')], outfile, bundle: true, platform: 'node', format: 'esm', logLevel: 'error',
        tsconfig: join(root, 'tsconfig.json'), define: { __DEV__: 'false' }, plugins: [standIns],
    });
    // Dates in the calendar module are local ones
    process.env.TZ = 'UTC';
    const { buildData } = await import(pathToFileURL(outfile).href);
    buildData({ root, publicFolder: resolve(publicFolder), out: resolve(out) });
} finally {
    rmSync(folder, { recursive: true });
}
