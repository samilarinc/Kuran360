import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { deleteFiles, freeBytes, hasFiles, readFile, readPiece, readText, saveFile } from '@/services/mapPackFiles';
import { MapPlace, parsePlaces } from '@/utils/mapPlaces';
import { loadGraph, RoutingGraph } from '@/utils/routing';

/**
 * Offline maps of Mecca and Medina, built by scripts/build_map_pack.py into public/map-packs/ and served from
 * kuran360.com: for each city a description (<city>.json) and three files, the drawing (pmtiles), the ways to find a
 * route on (graph) and the places to search (places). Files are kept under the pack's version, so that a new one
 * replaces the old only once it is complete.
 */

export type MapRegionId = 'mecca' | 'medina';

/** sizeMb is shown until the site's description of the pack is there */
export const MAP_REGIONS: { id: MapRegionId; center: { lat: number; lng: number }; sizeMb: number }[] = [
    { id: 'mecca', center: { lat: 21.4225, lng: 39.8262 }, sizeMb: 8.5 },
    { id: 'medina', center: { lat: 24.4672, lng: 39.6111 }, sizeMb: 4 },
];

const KINDS = ['pmtiles', 'graph', 'places'] as const;
type FileKind = typeof KINDS[number];

export interface MapPack {
    id: MapRegionId;
    /** What the app must be able to read; a pack of a later format is not offered */
    format: number;
    version: string;
    /** Day it was built, e.g. 2027-01-02 */
    built: string;
    /** [west, south, east, north] of the parts with every street */
    areas: [number, number, number, number][];
    files: Record<FileKind, { bytes: number; sha256: string }>;
}

type Packs = Partial<Record<MapRegionId, MapPack>>;

const FORMAT = 1;
const STORAGE_KEY = 'mapPacks.v1';
const BASE_URL = `${Platform.OS === 'web' ? '' : 'https://kuran360.com'}/map-packs`;

const nameOf = (pack: MapPack, kind: FileKind) => `${pack.id}-${pack.version}.${kind}`;
const namesOf = (pack: MapPack) => KINDS.map(kind => nameOf(pack, kind));

interface State {
    /** Null until the device's storage was read */
    installed: Packs | null;
    /** What the site offers, as far as it is known */
    offered: Packs;
}

let state: State = { installed: null, offered: {} };
const listeners = new Set<() => void>();
const setState = (change: Partial<State>) => {
    state = { ...state, ...change };
    listeners.forEach(listener => listener());
};
const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};
const getState = () => state;

export const packBytes = (pack: MapPack): number => KINDS.reduce((sum, kind) => sum + pack.files[kind].bytes, 0);

let loading: Promise<void> | null = null;
export const loadInstalledMaps = async (): Promise<Packs> => {
    loading ??= (async () => {
        let packs: Packs = {};
        try {
            packs = JSON.parse(await AsyncStorage.getItem(STORAGE_KEY) ?? '{}');
            // The browser may have cleared its database, and a phone's backup brings the list back without the files
            for (const pack of Object.values(packs)) {
                if (!(await hasFiles(namesOf(pack)).catch(() => false))) delete packs[pack.id];
            }
        } catch { }
        setState({ installed: packs });
    })();
    await loading;
    return state.installed ?? {};
};

const saveInstalled = async (packs: Packs) => {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(packs));
    setState({ installed: packs });
};

const fetchPack = async (id: MapRegionId): Promise<MapPack> => {
    const response = await fetch(`${BASE_URL}/${id}.json`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const pack: MapPack = await response.json();
    if (pack.format !== FORMAT || !pack.version || !KINDS.every(kind => pack.files?.[kind]?.sha256)) throw new Error('The map needs a newer app');
    return pack;
};

/** Asks the site which packs it has; without internet what is known stays */
export const checkOfferedMaps = async (): Promise<void> => {
    await Promise.all(MAP_REGIONS.map(async ({ id }) => {
        const pack = await fetchPack(id).catch(() => null);
        if (pack) setState({ offered: { ...state.offered, [id]: pack } });
    }));
};

export const hasMapUpdate = ({ installed, offered }: State, id: MapRegionId): boolean => {
    const mine = installed?.[id], theirs = offered[id];
    return !!mine && !!theirs && theirs.version !== mine.version && theirs.built >= mine.built;
};

/** The message of the error when the device has no room for a map */
export const STORAGE_FULL = 'storage-full';
/** What the browsers (by name), Android and iOS say */
const isStorageFull = (error: any): boolean =>
    error?.name === 'QuotaExceededError' || /ENOSPC|no space left|(not|n't) enough (free |disk |storage )*space|out of space/i.test(String(error?.message ?? error));

/** Downloads a city's map, or its newer version; progress is 0–1. On any failure what was there before stays. */
export const installMap = async (id: MapRegionId, onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<void> => {
    const before = (await loadInstalledMaps())[id];
    const pack = await fetchPack(id);
    if (before?.version === pack.version) return;
    const total = packBytes(pack);
    const free = await freeBytes();
    if (free !== null && free < total * 1.2) throw new Error(STORAGE_FULL);
    let done = 0;
    try {
        for (const kind of KINDS) {
            const { bytes, sha256 } = pack.files[kind];
            const url = `${BASE_URL}/${id}.${kind}?v=${pack.version}`;
            const hash = await saveFile(nameOf(pack, kind), url, received => onProgress(Math.min(0.99, (done + Math.min(received, bytes)) / total)), signal);
            if (hash !== sha256) throw new Error('The downloaded map is damaged (checksum mismatch)');
            done += bytes;
        }
        if (signal?.aborted) throw new Error('Aborted');
        await saveInstalled({ ...state.installed, [id]: pack });
    } catch (error) {
        await deleteFiles(namesOf(pack)).catch(() => { });
        throw isStorageFull(error) ? new Error(STORAGE_FULL) : error;
    }
    if (before) await deleteFiles(namesOf(before)).catch(() => { });
};

export const deleteMap = async (id: MapRegionId): Promise<void> => {
    const { [id]: pack, ...others } = await loadInstalledMaps();
    if (!pack) return;
    await saveInstalled(others);
    forget(id);
    await deleteFiles(namesOf(pack));
};

/** The maps on the device and on the site; `check` also asks the site */
export const useMapPacks = (check = false): State => {
    useEffect(() => {
        void loadInstalledMaps();
        if (check) void checkOfferedMaps();
    }, [check]);
    return useSyncExternalStore(subscribe, getState, getState);
};

const installedPack = async (id: MapRegionId): Promise<MapPack> => {
    const pack = (await loadInstalledMaps())[id];
    if (!pack) throw new Error(`The map of ${id} is not downloaded`);
    return pack;
};

/** A piece of the drawing, for the map's page */
export const readMapPiece = async (id: MapRegionId, offset: number, length: number): Promise<string | ArrayBuffer> =>
    readPiece(nameOf(await installedPack(id), 'pmtiles'), offset, length);

/** One city's ways and places stay in memory, for as long as its pack is the same */
const kept: { graph?: { name: string; value: Promise<RoutingGraph> }; places?: { name: string; value: Promise<MapPlace[]> } } = {};

const forget = (id: MapRegionId) => {
    if (kept.graph?.name.startsWith(`${id}-`)) kept.graph = undefined;
    if (kept.places?.name.startsWith(`${id}-`)) kept.places = undefined;
};

export const loadMapGraph = async (id: MapRegionId): Promise<RoutingGraph> => {
    const name = nameOf(await installedPack(id), 'graph');
    if (kept.graph?.name !== name) {
        const value = readFile(name).then(loadGraph);
        value.catch(() => { kept.graph = undefined; });
        kept.graph = { name, value };
    }
    return kept.graph!.value;
};

export const loadMapPlaces = async (id: MapRegionId): Promise<MapPlace[]> => {
    const name = nameOf(await installedPack(id), 'places');
    if (kept.places?.name !== name) {
        const value = readText(name).then(text => parsePlaces(JSON.parse(text)));
        value.catch(() => { kept.places = undefined; });
        kept.places = { name, value };
    }
    return kept.places!.value;
};
