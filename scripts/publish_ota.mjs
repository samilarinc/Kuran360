#!/usr/bin/env node
// Publishes the working tree's JavaScript as an over-the-air update for the store apps (expo-updates).
//
//   [OTA_RUNTIME=<runtime version>[,<another>...]] node scripts/publish_ota.mjs [--platform android|ios|all] [--live] [--skip-tests] [--allow-dirty] [--dry-run]
//
// --live publishes for every released build that takes updates: the runtimes in public/app-versions.json.
//
// Exports the native bundles, writes an expo-updates manifest per platform and uploads them to kuran360.com/ota/
// (DEPLOY_TARGET in .env). Apps fetch https://kuran360.com/ota/manifest, which nginx answers with
// ota/<runtime version>/<platform>/manifest.json, so an update only reaches binaries whose native code has the
// same fingerprint. The launch bundle and assets are uploaded under ota/assets/ by content hash and never change.
// Setup and server config: docs/ota-updates.md.
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, copyFileSync, existsSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE_URL = 'https://kuran360.com/ota';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback) => {
    const i = args.indexOf(name);
    return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const platformArg = option('--platform', 'android');
const platforms = platformArg === 'all' ? ['android', 'ios'] : [platformArg];
if (!platforms.every((p) => p === 'android' || p === 'ios')) {
    console.error('Usage: node scripts/publish_ota.mjs [--platform android|ios|all] [--skip-tests] [--allow-dirty] [--dry-run]');
    process.exit(1);
}

const run = (cmd, cmdArgs, opts = {}) =>
    execFileSync(cmd, cmdArgs, { cwd: ROOT, stdio: opts.capture ? ['ignore', 'pipe', 'inherit'] : 'inherit', encoding: 'utf8', maxBuffer: 1 << 28 });

const envValue = (key) => {
    const line = readFileSync(join(ROOT, '.env'), 'utf8').split('\n').find((l) => l.startsWith(`${key}=`));
    return line ? line.slice(key.length + 1).trim() : '';
};

const sha256Base64Url = (buf) => createHash('sha256').update(buf).digest('base64url');
const md5Hex = (buf) => createHash('md5').update(buf).digest('hex');

const CONTENT_TYPES = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
    ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2', json: 'application/json',
    mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', mp4: 'video/mp4', html: 'text/html', txt: 'text/plain',
};

// Uncommitted changes would ship without a commit to point back to
const commit = run('git', ['rev-parse', '--short', 'HEAD'], { capture: true }).trim();
const dirty = run('git', ['status', '--porcelain', '--untracked-files=no'], { capture: true }).trim();
if (dirty && !flag('--allow-dirty')) {
    console.error('The working tree has uncommitted changes; commit them or pass --allow-dirty.');
    process.exit(1);
}

const target = envValue('DEPLOY_TARGET');
if (!target && !flag('--dry-run')) {
    console.error('DEPLOY_TARGET is not set in .env (e.g. DEPLOY_TARGET=user@host:quran/)');
    process.exit(1);
}

if (!flag('--skip-tests')) {
    console.log('>> typecheck and unit tests');
    run('npx', ['tsc', '--noEmit']);
    run('npx', ['jest', '--silent']);
}

console.log('>> building msarinc-common');
execFileSync('npm', ['run', 'build'], { cwd: join(ROOT, 'msarinc-common'), stdio: 'inherit' });

const expoConfig = JSON.parse(run('npx', ['expo', 'config', '--type', 'public', '--json'], { capture: true }));
const work = mkdtempSync(join(tmpdir(), 'kuran360-ota-'));
const upload = join(work, 'upload');
mkdirSync(join(upload, 'assets'), { recursive: true });
let manifestTime = Math.floor(Date.now() / 1000);

try {
    for (const platform of platforms) {
        const resolved = JSON.parse(run('npx', ['expo-updates', 'runtimeversion:resolve', '--platform', platform], { capture: true }));
        // OTA_RUNTIME=<fingerprint> publishes for an older store build whose runtime this checkout can't reproduce
        // (its JavaScript must still work with that build's native code)
        const live = flag('--live') ? JSON.parse(readFileSync(join(ROOT, 'public', 'app-versions.json'), 'utf8'))[platform].runtimes.join(',') : '';
        const runtimeVersions = (process.env.OTA_RUNTIME || live || resolved.runtimeVersion || '').split(',');
        for (const runtimeVersion of runtimeVersions) {
            if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(runtimeVersion)) throw new Error(`Unexpected runtime version: ${runtimeVersion}`);
        }

        console.log(`>> exporting ${platform} (runtime ${runtimeVersions.join(', ')})`);
        const out = join(work, `export-${platform}`);
        run('npx', ['expo', 'export', '--platform', platform, '--output-dir', out]);
        const meta = JSON.parse(readFileSync(join(out, 'metadata.json'), 'utf8')).fileMetadata[platform];

        const describe = (relPath, ext, isLaunchAsset) => {
            const file = join(out, relPath);
            const buf = readFileSync(file);
            // Metro names the bundle after its source, but its bytecode differs between exports: an export of the same
            // commit would overwrite the file an earlier manifest expects
            const name = isLaunchAsset ? `index-${md5Hex(buf)}.hbc` : basename(relPath);
            copyFileSync(file, join(upload, 'assets', name));
            return {
                hash: sha256Base64Url(buf),
                key: md5Hex(buf),
                fileExtension: isLaunchAsset ? '.bundle' : `.${ext}`,
                contentType: isLaunchAsset ? 'application/javascript' : CONTENT_TYPES[ext] || 'application/octet-stream',
                url: `${BASE_URL}/assets/${name}`,
            };
        };

        const launchAsset = describe(meta.bundle, null, true);
        const assets = meta.assets.map((a) => describe(a.path, a.ext, false));
        for (const runtimeVersion of runtimeVersions) {
            const manifest = {
                id: randomUUID(),
                createdAt: new Date(manifestTime * 1000).toISOString(),
                runtimeVersion,
                launchAsset,
                assets,
                metadata: { commit },
                // Constants.expoConfig comes from here once an update runs (src/services/firebase.ts reads extra)
                extra: { expoClient: expoConfig },
            };
            const dir = join(upload, runtimeVersion, platform);
            mkdirSync(dir, { recursive: true });
            const manifestFile = join(dir, 'manifest.json');
            writeFileSync(manifestFile, JSON.stringify(manifest));
            // Each manifest needs a time of its own, or a phone moved to a newer store build can't update: with equal
            // times and sizes nginx's ETags match, so it gets 304 and keeps its old build's cached manifest, and
            // expo-updates can't store two updates with the same createdAt
            utimesSync(manifestFile, manifestTime, manifestTime);
            manifestTime -= 1;
            console.log(`   ${runtimeVersion}: ${assets.length} assets, update ${manifest.id}`);
        }
    }

    if (flag('--dry-run')) {
        console.log(`>> dry run: the files are in ${upload}`);
    } else {
        const dest = `${target.replace(/\/?$/, '/')}ota/`;
        console.log(`>> uploading to ${dest}`);
        // Assets first, so no manifest points at a file that isn't there yet
        run('rsync', ['-az', '--mkpath', `${upload}/assets/`, `${dest}assets/`]);
        run('rsync', ['-az', '--exclude', 'assets/', `${upload}/`, dest]);
        console.log(`>> published ${commit} for ${platforms.join(', ')}; phones pick it up on the next launch and run it on the one after`);
    }
} finally {
    if (!flag('--dry-run') && existsSync(work)) rmSync(work, { recursive: true, force: true });
}
