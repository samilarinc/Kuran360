jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));
jest.mock('expo-file-system/legacy', () => ({ documentDirectory: '' }));
jest.mock('expo-crypto', () => ({
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    digestStringAsync: async (_algorithm: string, text: string) =>
        require('crypto').createHash('sha256').update(text, 'utf8').digest('hex'),
}));

import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
    getPackForTranslation,
    installPack,
    isPackInstalled,
    loadInstalledPacks,
    onPacksChanged,
    PackStorage,
    removePack,
    setPackStorage,
    TRANSLATION_PACKS,
    TranslationPack,
    withPackTranslations,
} from '../../src/services/translationPacks';

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

const TEXTS = { '1:1': 'Rahmân ve Rahîm olan Allah\'ın adıyla.', '112:2': '"Allah Samed\'dir (şıkça)."' };
const FILE = JSON.stringify(TEXTS);
const pack: TranslationPack = {
    id: 'test',
    name: 'Test Meali',
    version: 1,
    file: 'test.json',
    bytes: Buffer.byteLength(FILE),
    sha256: sha256(FILE),
};

/** A pack as the app declares it, so the lookup by translation name finds it */
const registerTestPack = () => {
    TRANSLATION_PACKS.push(pack);
    return () => { TRANSLATION_PACKS.splice(TRANSLATION_PACKS.indexOf(pack), 1); };
};

const memoryStorage = (): PackStorage & { files: Map<string, string> } => {
    const files = new Map<string, string>();
    return {
        files,
        read: async id => files.get(id) ?? null,
        write: async (id, text) => { files.set(id, text); },
        remove: async id => { files.delete(id); },
    };
};

const respond = (body: string, init: { ok?: boolean; status?: number } = {}) => ({
    ok: init.ok ?? true,
    status: init.status ?? 200,
    text: async () => body,
});

let storage: ReturnType<typeof memoryStorage>;
let unregister: () => void;

beforeEach(() => {
    storage = memoryStorage();
    setPackStorage(storage);
    unregister = registerTestPack();
});

afterEach(() => {
    unregister();
    setPackStorage(null);
    delete (global as any).fetch;
});

describe('installPack', () => {
    it('downloads, verifies and saves a pack, and merges it into a verse', async () => {
        (global as any).fetch = jest.fn(async () => respond(FILE));
        const changed = jest.fn();
        const stop = onPacksChanged(changed);
        const progress: number[] = [];

        await installPack(pack, fraction => progress.push(fraction));
        stop();

        expect(isPackInstalled(pack.name)).toBe(true);
        expect(JSON.parse(storage.files.get(pack.id)!)).toEqual({ version: 1, texts: TEXTS });
        expect(progress[progress.length - 1]).toBe(1);
        expect(changed).toHaveBeenCalledTimes(1);
        expect(withPackTranslations(1, 1, { Base: 'x' })).toEqual({ Base: 'x', [pack.name]: TEXTS['1:1'] });
        // A verse the pack has no text for keeps just its own translations
        expect(withPackTranslations(2, 2, { Base: 'y' })).toEqual({ Base: 'y' });
    });

    it('reads the progress from a streamed body', async () => {
        const bytes = new TextEncoder().encode(FILE);
        const half = Math.floor(bytes.length / 2);
        const chunks = [bytes.slice(0, half), bytes.slice(half)];
        (global as any).fetch = jest.fn(async () => ({
            ok: true,
            status: 200,
            body: { getReader: () => ({ read: async () => (chunks.length ? { done: false, value: chunks.shift() } : { done: true }) }) },
        }));
        const progress: number[] = [];
        await installPack(pack, fraction => progress.push(fraction));
        expect(progress.length).toBeGreaterThan(2);
        expect(isPackInstalled(pack.name)).toBe(true);
    });

    it('rejects a file whose hash does not match and saves nothing', async () => {
        (global as any).fetch = jest.fn(async () => respond(JSON.stringify({ ...TEXTS, '1:1': 'tampered' })));
        await expect(installPack(pack)).rejects.toThrow(/checksum/);
        expect(isPackInstalled(pack.name)).toBe(false);
        expect(storage.files.size).toBe(0);
    });

    it('fails offline and leaves a previously installed pack alone', async () => {
        (global as any).fetch = jest.fn(async () => respond(FILE));
        await installPack(pack);
        (global as any).fetch = jest.fn(async () => { throw new TypeError('Network request failed'); });
        await expect(installPack(pack)).rejects.toThrow('Network request failed');
        expect(isPackInstalled(pack.name)).toBe(true);
        expect(withPackTranslations(1, 1, {})[pack.name]).toBe(TEXTS['1:1']);
    });

    it('fails on an HTTP error', async () => {
        (global as any).fetch = jest.fn(async () => respond('', { ok: false, status: 404 }));
        await expect(installPack(pack)).rejects.toThrow('HTTP 404');
        expect(isPackInstalled(pack.name)).toBe(false);
    });
});

describe('installed packs', () => {
    it('are loaded from storage and survive a restart', async () => {
        storage.files.set(pack.id, JSON.stringify({ version: 1, texts: TEXTS }));
        setPackStorage(storage);
        expect(isPackInstalled(pack.name)).toBe(false);
        await loadInstalledPacks();
        expect(isPackInstalled(pack.name)).toBe(true);
        expect(withPackTranslations(112, 2, undefined)[pack.name]).toBe(TEXTS['112:2']);
    });

    it('count a damaged file as not installed', async () => {
        storage.files.set(pack.id, '{not json');
        setPackStorage(storage);
        await loadInstalledPacks();
        expect(isPackInstalled(pack.name)).toBe(false);
    });

    it('are removed again', async () => {
        (global as any).fetch = jest.fn(async () => respond(FILE));
        await installPack(pack);
        await removePack(pack);
        expect(isPackInstalled(pack.name)).toBe(false);
        expect(storage.files.size).toBe(0);
        expect(withPackTranslations(1, 1, { Base: 'x' })).toEqual({ Base: 'x' });
    });
});

describe('the packs the app ships', () => {
    const real = TRANSLATION_PACKS.filter(p => p.id !== 'test');

    it.each(real.map(p => [p.id, p] as const))('%s: public/translations file matches the declared hash, size and verse set', (_id, p) => {
        const raw = readFileSync(join(__dirname, '../../public/translations', p.file));
        expect(raw.length).toBe(p.bytes);
        expect(sha256(raw.toString('utf8'))).toBe(p.sha256);
        const texts: Record<string, string> = JSON.parse(raw.toString('utf8'));
        expect(Object.keys(texts)).toHaveLength(6236);
        expect(Object.values(texts).every(text => text.trim().length > 0)).toBe(true);
        expect(texts['1:1']).toContain('Rahmân ve Rahîm');
    });

    it('have unique ids and names, each findable by translation name', () => {
        expect(new Set(real.map(p => p.id)).size).toBe(real.length);
        for (const p of real) expect(getPackForTranslation(p.name)).toBe(p);
    });

    it('are listed in the settings translations', () => {
        const source = readFileSync(join(__dirname, '../../src/contexts/SettingsContext.tsx'), 'utf8');
        for (const p of real) expect(source).toContain(`'${p.name}'`);
    });
});
