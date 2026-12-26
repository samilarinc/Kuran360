import { Platform } from 'react-native';
import { useSyncExternalStore } from 'react';
import * as FileSystem from 'expo-file-system/legacy';
import type { NetworkStateType } from 'expo-network';
import i18n from '@/i18n';
import { HAS_VC56_NATIVE } from '@/constants/nativeFeatures';
import { getReciter } from '@/constants/reciters';
import { cancelDownload, DOWNLOAD_KEYS, getDownloadState, startDownload } from '@/services/downloads';
import {
    AudioUnit, DOWNLOADABLE_RECITERS, downloadedBytes, localVersePath, pageSurahFileIds, parseVerseAudioUrl, toMb, unitFileIds,
    unitKey, unitSize,
} from '@/utils/offlineAudioUnits';

/**
 * Offline reciter downloads: an EveryAyah reciter's per-verse files saved on the device, by surah, juz or the whole
 * reciter. Units share the verse files, so nothing is downloaded twice. Files are fetched one by one (at most
 * MAX_CONCURRENT at a time) through one queue for one reciter at a time; its progress shows in the download store
 * (services/downloads.ts) under DOWNLOAD_KEYS.audio.
 *
 * Native: documentDirectory/audio/<reciter id>/<SSSAAA>.mp3. Web: the Cache API cache AUDIO_CACHE, keyed by the
 * file's EveryAyah URL (the service worker leaves that cache alone). Playback asks resolveVerseAudio for a local copy.
 *
 * With "only on Wi-Fi" on (native only), the queue waits while the device is not on Wi-Fi or Ethernet: a running
 * unit is stopped and put back at the head of the queue, and the queue goes on by itself when Wi-Fi returns.
 */

const MAX_CONCURRENT = 4;
const FILE_RETRIES = 2;
// Room left free on the device after a download, so the phone doesn't run out of space
const DISK_MARGIN_BYTES = 200e6;
// A whole reciter is offered on the web only when the browser's quota is this many times its size
const WEB_QUOTA_FACTOR = 2;
// Index changes during a download are announced at most this often, so the grids don't re-render per file
const EMIT_INTERVAL_MS = 400;

export const AUDIO_CACHE = 'kuran360-audio-v1';
const AUDIO_DIR = `${FileSystem.documentDirectory}audio/`;
const isWeb = Platform.OS === 'web';

/** Where the downloaded verse files live on the device (null on the web); Android Auto plays from here too */
export const OFFLINE_AUDIO_DIR: string | null = isWeb ? null : AUDIO_DIR;
const g = globalThis as any;

export const audioDownloadKey = (reciterId: string, unit: AudioUnit) => DOWNLOAD_KEYS.audio(reciterId, unitKey(unit));

/** The reciter id in an audio download key ('audio:<reciter>:<unit>'), or null for other keys */
export const reciterOfDownloadKey = (key: string): string | null => {
    const match = key.match(/^audio:([^:]+):/);
    return match ? match[1] : null;
};

// ---------------------------------------------------------------------------------------------------------------------
// Downloaded files: reciter id → file ids (SSSAAA), read from storage once, kept in step with every write

const index = new Map<string, Set<string>>();
let loadPromise: Promise<void> | null = null;
const listeners = new Set<() => void>();
let version = 0;
let emitTimer: ReturnType<typeof setTimeout> | null = null;

const emitNow = () => {
    if (emitTimer) { clearTimeout(emitTimer); emitTimer = null; }
    version++;
    listeners.forEach(listener => listener());
};
const emitSoon = () => {
    if (!emitTimer) emitTimer = setTimeout(emitNow, EMIT_INTERVAL_MS);
};
const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};

const filesOf = (reciterId: string): Set<string> => {
    let files = index.get(reciterId);
    if (!files) { files = new Set(); index.set(reciterId, files); }
    return files;
};

const openCache = async () => {
    if (!g.caches) throw new Error(i18n.t('offlineAudio.errors.noStorage'));
    return g.caches.open(AUDIO_CACHE);
};

const reciterDir = (reciterId: string) => `${AUDIO_DIR}${reciterId}/`;

/** Reads what is on the device; runs once (call it before asking what is downloaded) */
export const loadOfflineAudio = (): Promise<void> => {
    if (!loadPromise) {
        loadPromise = (async () => {
            try {
                if (isWeb) {
                    if (!g.caches) return;
                    const requests: Request[] = await (await openCache()).keys();
                    for (const request of requests) {
                        const parsed = parseVerseAudioUrl(request.url);
                        if (parsed) filesOf(parsed.reciterId).add(parsed.fileId);
                    }
                    return;
                }
                if (!(await FileSystem.getInfoAsync(AUDIO_DIR)).exists) return;
                for (const reciter of DOWNLOADABLE_RECITERS) {
                    const dir = reciterDir(reciter.id);
                    if (!(await FileSystem.getInfoAsync(dir)).exists) continue;
                    for (const name of await FileSystem.readDirectoryAsync(dir)) {
                        const match = name.match(/^(\d{6})\.mp3$/);
                        if (match) filesOf(reciter.id).add(match[1]);
                        // A file cut off by a closed app
                        else if (name.endsWith('.part')) FileSystem.deleteAsync(`${dir}${name}`, { idempotent: true }).catch(() => undefined);
                    }
                }
            } catch (e) {
                console.warn('Reading the offline audio failed:', e);
            } finally {
                emitNow();
            }
        })();
    }
    return loadPromise;
};

/** File ids downloaded for a reciter (live set: read, don't keep) */
export const getDownloadedFiles = (reciterId: string): ReadonlySet<string> => index.get(reciterId) ?? new Set();

/** Bytes a reciter's downloaded files take */
export const getReciterUsedBytes = (reciterId: string): number => downloadedBytes(reciterId, getDownloadedFiles(reciterId));

/** True when the surah's verses on the mushaf page, from `fromVerse` on, are downloaded for the reciter */
export const hasPageSurahDownloaded = (reciterId: string, pageNumber: number, surah: number, fromVerse: number): boolean => {
    const files = getDownloadedFiles(reciterId);
    const ids = pageSurahFileIds(pageNumber, surah, fromVerse);
    return ids.length > 0 && ids.every(id => files.has(id));
};

// ---------------------------------------------------------------------------------------------------------------------
// Playback

/**
 * The address to play a verse file from: the downloaded copy when there is one (a file:// path on the device, a blob
 * URL on the web, which the web player revokes when it is released), else the URL itself.
 */
export const resolveVerseAudio = async (url: string): Promise<string> => {
    const parsed = parseVerseAudioUrl(url);
    if (!parsed) return url;
    await loadOfflineAudio();
    const files = index.get(parsed.reciterId);
    if (!files?.has(parsed.fileId)) return url;
    if (!isWeb) return localVersePath(AUDIO_DIR, parsed.reciterId, parsed.fileId);
    try {
        const response: Response | undefined = await (await openCache()).match(url);
        if (!response) {
            // Cleared by the browser
            files.delete(parsed.fileId);
            emitSoon();
            return url;
        }
        return URL.createObjectURL(await response.blob());
    } catch {
        return url;
    }
};

// ---------------------------------------------------------------------------------------------------------------------
// Storage

let persistAsked = false;

/** Free room for downloads in bytes; null when unknown */
const getFreeBytes = async (): Promise<number | null> => {
    try {
        if (isWeb) {
            const estimate = await g.navigator?.storage?.estimate?.();
            return estimate?.quota ? estimate.quota - (estimate.usage ?? 0) : null;
        }
        return await FileSystem.getFreeDiskStorageAsync();
    } catch {
        return null;
    }
};

/**
 * Whether the whole reciter can be offered: always on the device; on the web only when the browser's storage quota
 * is well above its size (browsers evict or refuse big caches).
 */
export const canDownloadWholeReciter = async (reciterId: string): Promise<boolean> => {
    if (!isWeb) return true;
    try {
        const estimate = await g.navigator?.storage?.estimate?.();
        return !!estimate?.quota && estimate.quota > WEB_QUOTA_FACTOR * unitSize(reciterId, { kind: 'all' }).bytes;
    } catch {
        return false;
    }
};

const saveFile = async (reciterId: string, fileId: string, url: string, signal: AbortSignal) => {
    if (isWeb) {
        const response = await fetch(url, { signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        await (await openCache()).put(url, response);
        return;
    }
    const target = localVersePath(AUDIO_DIR, reciterId, fileId);
    // Saved next to the target and moved once complete, so a cut-off download never counts as a file
    const part = `${target}.part`;
    const result = await FileSystem.downloadAsync(url, part);
    if (result.status !== 200) {
        await FileSystem.deleteAsync(part, { idempotent: true });
        throw new Error(`HTTP ${result.status}`);
    }
    await FileSystem.moveAsync({ from: part, to: target });
};

const removeFiles = async (reciterId: string, fileIds: Iterable<string>) => {
    const files = filesOf(reciterId);
    const reciter = getReciter(reciterId);
    const cache = isWeb ? await openCache() : null;
    try {
        for (const fileId of fileIds) {
            if (cache) await cache.delete(`${reciter.folder}/${fileId}.mp3`);
            else await FileSystem.deleteAsync(localVersePath(AUDIO_DIR, reciterId, fileId), { idempotent: true });
            files.delete(fileId);
        }
    } finally {
        emitNow();
    }
};

/** Deletes a unit's files (a verse shared with another downloaded unit goes too: the files are shared) */
export const deleteAudioUnit = (reciterId: string, unit: AudioUnit) =>
    removeFiles(reciterId, unitFileIds(unit).filter(id => getDownloadedFiles(reciterId).has(id)));

/** Deletes every downloaded file of a reciter, stopping its downloads first */
export const deleteReciterAudio = async (reciterId: string) => {
    if (queue.reciterId === reciterId) clearQueue();
    if (isWeb) {
        await removeFiles(reciterId, [...getDownloadedFiles(reciterId)]);
        return;
    }
    await FileSystem.deleteAsync(reciterDir(reciterId), { idempotent: true });
    index.delete(reciterId);
    emitNow();
};

// ---------------------------------------------------------------------------------------------------------------------
// Queue: one reciter's units, downloaded one after the other

interface Queue {
    reciterId: string | null;
    current: AudioUnit | null;
    pending: AudioUnit[];
    /** Units stopped by pause (or a failure), picked up again by resume */
    paused: AudioUnit[];
    /** Files this queue downloaded, offered for deletion when it is cancelled */
    newFiles: Set<string>;
    /** Pending units held back until the device is on Wi-Fi ("only on Wi-Fi") */
    waitingForWifi: boolean;
}

const queue: Queue = { reciterId: null, current: null, pending: [], paused: [], newFiles: new Set(), waitingForWifi: false };
let queueVersion = 0;
const queueListeners = new Set<() => void>();
const emitQueue = () => {
    queueVersion++;
    queueListeners.forEach(listener => listener());
};
const subscribeQueue = (listener: () => void) => {
    queueListeners.add(listener);
    return () => { queueListeners.delete(listener); };
};

const sameUnit = (a: AudioUnit | null, b: AudioUnit) => !!a && unitKey(a) === unitKey(b);

const clearQueue = () => {
    const { reciterId, current } = queue;
    queue.pending = [];
    queue.paused = [];
    queue.current = null;
    queue.newFiles = new Set();
    queue.reciterId = null;
    queue.waitingForWifi = false;
    if (reciterId && current) cancelDownload(audioDownloadKey(reciterId, current));
    emitQueue();
};

const downloadTask = (reciterId: string, unit: AudioUnit) =>
    async (onProgress: (update: { progress: number; downloadedBytes: number; totalBytes: number }) => void, signal: AbortSignal) => {
        await loadOfflineAudio();
        const reciter = getReciter(reciterId);
        const files = filesOf(reciterId);
        const ids = unitFileIds(unit);
        const missing = ids.filter(id => !files.has(id));
        const totalBytes = unitSize(reciterId, unit).bytes;
        const report = () => {
            const have = ids.length - missing.length + done;
            onProgress({
                progress: Math.floor((have / ids.length) * 100),
                downloadedBytes: Math.round((totalBytes * have) / ids.length),
                totalBytes,
            });
        };
        let done = 0;
        report();
        if (missing.length === 0) return;

        const needed = Math.round((totalBytes * missing.length) / ids.length);
        const free = await getFreeBytes();
        if (free !== null && free < needed + (isWeb ? 0 : DISK_MARGIN_BYTES)) {
            throw new Error(i18n.t('offlineAudio.errors.noSpace', { need: toMb(needed), free: toMb(Math.max(free, 0)) }));
        }
        if (isWeb && !persistAsked) {
            persistAsked = true;
            g.navigator?.storage?.persist?.().catch(() => undefined);
        }
        if (!isWeb) await FileSystem.makeDirectoryAsync(reciterDir(reciterId), { intermediates: true });

        let next = 0;
        // In an object: a plain variable set inside the workers would stay narrowed to null below
        const failure: { error: Error | null } = { error: null };
        const worker = async () => {
            while (next < missing.length && !signal.aborted && !failure.error) {
                const fileId = missing[next++];
                for (let attempt = 0; ; attempt++) {
                    try {
                        await saveFile(reciterId, fileId, `${reciter.folder}/${fileId}.mp3`, signal);
                        break;
                    } catch (e: any) {
                        if (signal.aborted) return;
                        if (attempt >= FILE_RETRIES) {
                            const quota = e?.name === 'QuotaExceededError';
                            failure.error = new Error(quota ? i18n.t('offlineAudio.errors.quota') : String(e?.message ?? e));
                            return;
                        }
                    }
                }
                files.add(fileId);
                queue.newFiles.add(fileId);
                done++;
                report();
                emitSoon();
            }
        };
        await Promise.all(Array.from({ length: Math.min(MAX_CONCURRENT, missing.length) }, worker));
        emitNow();
        if (failure.error) throw failure.error;
        if (signal.aborted) throw new Error('aborted');
    };

let running = false;

const runQueue = async () => {
    if (running) return;
    running = true;
    try {
        while (queue.reciterId && queue.pending.length > 0) {
            if (!networkAllowsDownloads()) {
                queue.waitingForWifi = true;
                break;
            }
            queue.waitingForWifi = false;
            const reciterId = queue.reciterId;
            const unit = queue.pending.shift()!;
            queue.current = unit;
            emitQueue();
            const ok = await startDownload(audioDownloadKey(reciterId, unit), downloadTask(reciterId, unit));
            // Cleared (cancel, delete all) while it ran: whatever was queued since is picked up below
            if (queue.reciterId !== reciterId) break;
            queue.current = null;
            if (!ok) {
                // Left Wi-Fi: holdForWifi already put the unit back in front of the queue
                if (queue.waitingForWifi) break;
                // Paused: pause() already moved the rest. Failed: keep it all for resume; the error shows on the unit
                const failed = getDownloadState(audioDownloadKey(reciterId, unit)).error !== null;
                if (failed) {
                    queue.paused = [unit, ...queue.pending, ...queue.paused];
                    queue.pending = [];
                }
                break;
            }
        }
        if (queue.reciterId && queue.pending.length === 0 && queue.paused.length === 0 && !queue.current) {
            queue.reciterId = null;
            queue.newFiles = new Set();
        }
    } finally {
        running = false;
        emitQueue();
    }
    // Queued while this run was stopping
    if (queue.reciterId && queue.pending.length > 0 && networkAllowsDownloads()) void runQueue();
};

export type EnqueueResult = 'started' | 'queued' | 'busy';

/**
 * Adds a unit to the reciter's queue and starts it. 'busy' when another reciter's queue is downloading (one
 * reciter at a time); a paused queue of another reciter is dropped.
 */
export const downloadAudioUnit = (reciterId: string, unit: AudioUnit): EnqueueResult => {
    if (queue.reciterId && queue.reciterId !== reciterId) {
        if (queue.current || queue.pending.length > 0) return 'busy';
        clearQueue();
    }
    queue.reciterId = reciterId;
    queue.paused = queue.paused.filter(u => !sameUnit(u, unit));
    if (sameUnit(queue.current, unit) || queue.pending.some(u => sameUnit(u, unit))) return 'queued';
    // The whole reciter makes the smaller units redundant
    if (unit.kind === 'all') {
        queue.pending = [];
        queue.paused = [];
    }
    queue.pending.push(unit);
    const wasRunning = running;
    emitQueue();
    void runQueue();
    return wasRunning ? 'queued' : 'started';
};

/** Stops the queue; downloaded files stay, resume picks up where it stopped */
export const pauseAudioQueue = () => {
    const { reciterId, current } = queue;
    if (!reciterId) return;
    queue.paused = [...(current ? [current] : []), ...queue.pending, ...queue.paused];
    queue.pending = [];
    queue.current = null;
    queue.waitingForWifi = false;
    if (current) cancelDownload(audioDownloadKey(reciterId, current));
    emitQueue();
};

export const resumeAudioQueue = () => {
    if (!queue.reciterId || queue.paused.length === 0) return;
    queue.pending = [...queue.pending, ...queue.paused];
    queue.paused = [];
    emitQueue();
    void runQueue();
};

/** Stops and forgets the queue; with deleteFiles also removes the files it downloaded */
export const cancelAudioQueue = async (deleteFiles: boolean) => {
    const { reciterId, newFiles } = queue;
    if (!reciterId) return;
    clearQueue();
    if (deleteFiles) await removeFiles(reciterId, [...newFiles]);
};

export interface AudioQueueState {
    reciterId: string | null;
    current: AudioUnit | null;
    pending: AudioUnit[];
    paused: AudioUnit[];
    /** The pending units wait for Wi-Fi ("only on Wi-Fi") */
    waitingForWifi: boolean;
}

export const getAudioQueue = (): AudioQueueState => ({
    reciterId: queue.reciterId,
    current: queue.current,
    pending: [...queue.pending],
    paused: [...queue.paused],
    waitingForWifi: queue.waitingForWifi,
});

// ---------------------------------------------------------------------------------------------------------------------
// Only on Wi-Fi (native; the web has no reliable connection type)

// Loaded only where the native part exists: importing it throws on older builds
const Network: typeof import('expo-network') | null = !isWeb && HAS_VC56_NATIVE ? require('expo-network') : null;

let wifiOnly = false;
/** The connection type, null until known */
let networkType: NetworkStateType | null = null;
let networkSubscription: { remove: () => void } | null = null;

const UNMETERED = new Set<NetworkStateType | undefined>([Network?.NetworkStateType.WIFI, Network?.NetworkStateType.ETHERNET]);

function networkAllowsDownloads(): boolean {
    return !wifiOnly || (networkType !== null && UNMETERED.has(networkType));
}

/** Off Wi-Fi: the running unit stops and goes back in front of the queue, which waits */
const holdForWifi = () => {
    const { reciterId, current } = queue;
    if (!reciterId || (!current && queue.pending.length === 0)) return;
    queue.waitingForWifi = true;
    if (current) {
        queue.pending = [current, ...queue.pending];
        queue.current = null;
        cancelDownload(audioDownloadKey(reciterId, current));
    }
    emitQueue();
};

const onNetworkChange = (type: NetworkStateType | null) => {
    networkType = type;
    if (!networkAllowsDownloads()) holdForWifi();
    else if (queue.reciterId && queue.pending.length > 0 && !running) void runQueue();
};

/** Turns "only on Wi-Fi" on or off (the setting audioDownloadsWifiOnly); a no-op on the web and on older builds */
export const setAudioWifiOnly = (on: boolean) => {
    if (!Network || on === wifiOnly) return;
    wifiOnly = on;
    if (!on) {
        networkSubscription?.remove();
        networkSubscription = null;
        networkType = null;
        if (queue.waitingForWifi) {
            queue.waitingForWifi = false;
            emitQueue();
            void runQueue();
        }
        return;
    }
    // Until the type is known, the next unit waits (a running one goes on until the answer comes)
    networkSubscription = Network.addNetworkStateListener(state => onNetworkChange(state.type ?? null));
    Network.getNetworkStateAsync()
        .then(state => { if (wifiOnly) onNetworkChange(state.type ?? null); })
        .catch(() => { if (wifiOnly) onNetworkChange(null); });
};

// ---------------------------------------------------------------------------------------------------------------------
// Hooks

/** Re-renders when downloaded files change; returns the reciter's files (a fresh set per change) */
export const useOfflineFiles = (reciterId: string | null): ReadonlySet<string> => {
    const current = useSyncExternalStore(subscribe, () => version, () => version);
    // A copy per version, so memoized children see a change
    return snapshotFiles(reciterId, current);
};

const snapshots = new Map<string, { version: number; files: ReadonlySet<string> }>();
const EMPTY: ReadonlySet<string> = new Set();
const snapshotFiles = (reciterId: string | null, current: number): ReadonlySet<string> => {
    if (!reciterId) return EMPTY;
    const cached = snapshots.get(reciterId);
    if (cached && cached.version === current) return cached.files;
    const files = new Set(getDownloadedFiles(reciterId));
    snapshots.set(reciterId, { version: current, files });
    return files;
};

/** Re-renders on any index change, for lists of several reciters */
export const useOfflineAudioVersion = () => useSyncExternalStore(subscribe, () => version, () => version);

/** The download queue, re-rendering when it changes */
export const useAudioQueue = (): AudioQueueState => {
    useSyncExternalStore(subscribeQueue, () => queueVersion, () => queueVersion);
    return getAudioQueue();
};
