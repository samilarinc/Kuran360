import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Crypto from 'expo-crypto';

/**
 * Extra translation packs: translations that are not in the base data (allVerses.json) and are downloaded on their
 * own, only when the user picks them in Settings. A pack is one small JSON file, a flat map of "<surah>:<verse>" to
 * the translation text, checked against a sha256 before it is saved. Saved packs live outside the verse database
 * (a file on the device, the Cache API on the web), so a new base data download neither removes nor re-downloads them.
 *
 * To add a translation: build its file under public/translations/, add an entry to TRANSLATION_PACKS and the name to
 * AVAILABLE_TRANSLATIONS (SettingsContext). Bump `version` (and the hash) when the file changes.
 */

export interface TranslationPack {
    id: string;
    /** The translation's name: the key in a verse's translations, and what the settings list shows */
    name: string;
    /** Bump when the file changes; an installed older version is replaced the next time the pack is downloaded */
    version: number;
    /** File name under public/translations/ */
    file: string;
    /** Size of the file in bytes, shown before downloading */
    bytes: number;
    /** sha256 of the file, lowercase hex */
    sha256: string;
}

export const TRANSLATION_PACKS: TranslationPack[] = [
    {
        id: 'muhammed-huseyin',
        name: 'Muhammed Hüseyin (R.A.) Meali (Âyetlere Göre Genişletilmiş)',
        version: 1,
        file: 'muhammed-huseyin-genisletilmis.json',
        bytes: 1263236,
        sha256: '01982ae05ac17a927ab93cd0f46f778e4252e68724ec1cf8c86ed5cc6277d494',
    },
    {
        // Built by scripts/build_elik.py, together with the elik-tr tafsir
        id: 'elik',
        name: 'Hasan Elik-Muhammed Coşkun Meali (Tevhit Mesajı)',
        version: 1,
        file: 'elik-tevhit-mesaji.json',
        bytes: 1797265,
        sha256: '014eaf6bb5e626f3fc8570f42f6c46fc4cef94f8fbe6c077dbc10c47c4028c3f',
    },
];

export type PackTexts = Record<string, string>;

/** Where installed packs are kept; replaceable in tests. */
export interface PackStorage {
    read(id: string): Promise<string | null>;
    write(id: string, text: string): Promise<void>;
    remove(id: string): Promise<void>;
}

const g = globalThis as any;
const BASE_URL = Platform.OS === 'web' ? '' : 'https://kuran360.com';
const DIR = `${FileSystem.documentDirectory}translations/`;
// Must not start with 'kuran360-': the service worker deletes every such cache that isn't its current one
const WEB_CACHE = 'translation-packs-cache';
const cacheKey = (id: string) => `/translation-packs/${id}`;

const defaultStorage: PackStorage = {
    async read(id) {
        try {
            if (Platform.OS === 'web') {
                if (!g.caches) return null;
                const response = await (await g.caches.open(WEB_CACHE)).match(cacheKey(id));
                return response ? await response.text() : null;
            }
            const path = `${DIR}${id}.json`;
            if (!(await FileSystem.getInfoAsync(path)).exists) return null;
            return await FileSystem.readAsStringAsync(path);
        } catch {
            return null;
        }
    },
    async write(id, text) {
        if (Platform.OS === 'web') {
            if (!g.caches) throw new Error('Cache storage is not available');
            await (await g.caches.open(WEB_CACHE)).put(cacheKey(id), new Response(text, { headers: { 'Content-Type': 'application/json' } }));
            return;
        }
        await FileSystem.makeDirectoryAsync(DIR, { intermediates: true });
        // Written next to the target and moved once complete, so a failed write never leaves a broken pack
        const target = `${DIR}${id}.json`;
        await FileSystem.writeAsStringAsync(`${target}.part`, text);
        await FileSystem.moveAsync({ from: `${target}.part`, to: target });
    },
    async remove(id) {
        if (Platform.OS === 'web') {
            if (g.caches) await (await g.caches.open(WEB_CACHE)).delete(cacheKey(id));
            return;
        }
        await FileSystem.deleteAsync(`${DIR}${id}.json`, { idempotent: true });
    },
};

let storage: PackStorage = defaultStorage;
export const setPackStorage = (replacement: PackStorage | null) => {
    storage = replacement ?? defaultStorage;
    installed.clear();
    loadPromise = null;
};

/** What is saved for a pack: its version and texts */
interface SavedPack {
    version: number;
    texts: PackTexts;
}

/** Installed packs by translation name */
const installed = new Map<string, SavedPack & { id: string }>();
let loadPromise: Promise<void> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(listener => listener());

/** Runs `listener` whenever a pack is installed or removed (e.g. to drop cached surahs). */
export const onPacksChanged = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};

export const getPackForTranslation = (name: string): TranslationPack | undefined =>
    TRANSLATION_PACKS.find(pack => pack.name === name);

/** Reads every installed pack into memory; call before looking verses up. Runs once. */
export const loadInstalledPacks = (): Promise<void> => {
    if (!loadPromise) {
        loadPromise = (async () => {
            for (const pack of TRANSLATION_PACKS) {
                const raw = await storage.read(pack.id);
                if (!raw) continue;
                try {
                    const saved = JSON.parse(raw) as SavedPack;
                    if (saved && typeof saved.version === 'number' && saved.texts) installed.set(pack.name, { ...saved, id: pack.id });
                } catch {
                    // A damaged file counts as not installed
                }
            }
        })();
    }
    return loadPromise;
};

/** True when the pack is on the device (an older version still works until it is downloaded again). */
export const isPackInstalled = (name: string): boolean => installed.has(name);

/** Installed, but older than the version the app knows. */
export const isPackOutdated = (pack: TranslationPack): boolean => {
    const saved = installed.get(pack.name);
    return !!saved && saved.version < pack.version;
};

/** Adds the installed packs' texts for one verse to its translations. */
export const withPackTranslations = (
    surah: number,
    verse: number,
    translations: Record<string, string> | undefined,
): Record<string, string> => {
    if (installed.size === 0) return translations ?? {};
    const merged = { ...(translations ?? {}) };
    const key = `${surah}:${verse}`;
    installed.forEach((saved, name) => {
        const text = saved.texts[key];
        if (text) merged[name] = text;
    });
    return merged;
};

/** Downloads a pack, checks its sha256 and size, and saves it. Throws (and saves nothing) on any failure. */
export const installPack = async (
    pack: TranslationPack,
    onProgress?: (fraction: number) => void,
    signal?: AbortSignal,
): Promise<void> => {
    await loadInstalledPacks();
    const response = await fetch(`${BASE_URL}/translations/${pack.file}?v=${pack.version}`, { signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    let text: string;
    const reader = response.body?.getReader?.();
    if (reader) {
        const chunks: Uint8Array[] = [];
        let received = 0;
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            chunks.push(value);
            received += value.length;
            onProgress?.(Math.min(0.95, received / pack.bytes));
        }
        const all = new Uint8Array(received);
        let offset = 0;
        for (const chunk of chunks) { all.set(chunk, offset); offset += chunk.length; }
        text = new TextDecoder('utf-8').decode(all);
    } else {
        text = await response.text();
    }

    const hash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, text);
    if (hash.toLowerCase() !== pack.sha256) throw new Error('The downloaded translation is damaged (checksum mismatch)');
    const texts = JSON.parse(text) as PackTexts;
    if (!texts || typeof texts !== 'object' || Object.keys(texts).length === 0) throw new Error('The downloaded translation is empty');

    const saved: SavedPack = { version: pack.version, texts };
    await storage.write(pack.id, JSON.stringify(saved));
    installed.set(pack.name, { ...saved, id: pack.id });
    onProgress?.(1);
    emit();
};

export const removePack = async (pack: TranslationPack): Promise<void> => {
    await storage.remove(pack.id);
    installed.delete(pack.name);
    emit();
};
