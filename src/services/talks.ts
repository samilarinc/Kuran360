/**
 * Talks: YouTube series (a playlist) or single videos the user adds by link, with what was watched,
 * where each video was left and timestamped notes. Kept on the device and, when signed in, in
 * users/{uid}/data/talks; the newer of the two wins.
 * Playlists are read through kuran360.com/api/youtube/ (server/youtube-proxy), which holds the API key.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc, getDoc, setDoc } from '@/services/firestore';
import { db } from '@/services/firebase';

const API = 'https://kuran360.com/api/youtube';
const STORAGE_KEY = 'talks.v1';

export interface TalkItem {
    videoId: string;
    title: string;
    thumbnail: string;
    /** Length in seconds; 0 when YouTube didn't say */
    seconds: number;
    /** false when the owner turned embedding off: it opens on YouTube instead of in the player */
    embeddable?: boolean;
}

export interface TalkSeries {
    /** The playlist id, or "v:" + the video id for a single video */
    id: string;
    kind: 'playlist' | 'video';
    title: string;
    items: TalkItem[];
    /** false when the playlist came from YouTube's short feed (its newest 15 videos only) */
    complete: boolean;
    addedAt: number;
    /** The video last opened, to continue from */
    lastVideoId?: string;
    /** When it was last opened: the most recent one heads the list as the place to continue */
    openedAt?: number;
}

export interface TalkNote {
    id: string;
    /** Seconds into the video */
    at: number;
    text: string;
    createdAt: number;
}

export interface TalksState {
    series: TalkSeries[];
    /** videoId -> when it was marked watched */
    watched: Record<string, number>;
    /** videoId -> seconds it was left at */
    positions: Record<string, number>;
    notes: Record<string, TalkNote[]>;
    updatedAt: number;
}

export const EMPTY_TALKS: TalksState = { series: [], watched: {}, positions: {}, notes: {}, updatedAt: 0 };

export type ParsedLink = ({ kind: 'playlist'; id: string } | { kind: 'video'; id: string }) & {
    /** The video the link points at (a playlist link may name one too) and the second it starts at (t=2127, t=35m27s) */
    videoId?: string;
    start?: number;
};

/** YouTube's t / start parameter: plain seconds or 1h2m3s */
const parseStart = (value: string | null): number | undefined => {
    if (!value) return undefined;
    if (/^\d+s?$/.test(value)) return Number.parseInt(value, 10) || undefined;
    const m = value.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
    if (!m) return undefined;
    const seconds = (Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0)) * 60 + Number(m[3] ?? 0);
    return seconds || undefined;
};

const ID = /^[A-Za-z0-9_-]{6,64}$/;
export const isVideoId = (id: unknown): id is string => typeof id === 'string' && ID.test(id);

/** A YouTube link (watch, youtu.be, shorts, embed, playlist) read as a playlist or a single video; null if it isn't one */
export const parseYouTubeLink = (text: string): ParsedLink | null => {
    let url: URL;
    try {
        const trimmed = text.trim();
        url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    } catch {
        return null;
    }
    const host = url.hostname.replace(/^(www\.|m\.|music\.)/, '');
    if (!['youtube.com', 'youtu.be', 'youtube-nocookie.com'].includes(host)) return null;
    const path = url.pathname.split('/').filter(Boolean);
    const found = host === 'youtu.be'
        ? path[0]
        : url.searchParams.get('v') ?? (['shorts', 'embed', 'live', 'v'].includes(path[0]) ? path[1] : undefined);
    const videoId = found && ID.test(found) ? found : undefined;
    const start = videoId ? parseStart(url.searchParams.get('t') ?? url.searchParams.get('start')) : undefined;
    const list = url.searchParams.get('list');
    // A video opened from a playlist carries the list too: the series is what the user means
    if (list && ID.test(list) && !list.startsWith('RD')) return { kind: 'playlist', id: list, videoId, start };
    return videoId ? { kind: 'video', id: videoId, videoId, start } : null;
};

const getJson = async (url: string) => {
    // Always asks the server (it caches YouTube's answers itself): a refresh must not get the browser's old copy
    const res = await fetch(url, { cache: 'no-store' });
    if (res.status === 404) throw new Error('notFound');
    if (!res.ok) throw new Error('unavailable');
    return res.json();
};

/** The series for a link, read from YouTube; throws "notFound" or "unavailable" */
export const fetchSeries = async (link: ParsedLink): Promise<TalkSeries> => {
    if (link.kind === 'playlist') {
        const data = await getJson(`${API}/playlist?id=${encodeURIComponent(link.id)}`);
        if (!data.items?.length) throw new Error('notFound');
        return { id: link.id, kind: 'playlist', title: data.title, items: data.items, complete: !!data.complete, addedAt: Date.now() };
    }
    const data = await getJson(`${API}/video?id=${encodeURIComponent(link.id)}`);
    return {
        id: `v:${link.id}`,
        kind: 'video',
        title: data.title,
        items: [{ videoId: link.id, title: data.title, thumbnail: data.thumbnail, seconds: 0, embeddable: data.embeddable !== false }],
        complete: true,
        addedAt: Date.now(),
    };
};

const isRecord = (value: unknown): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value);

/** A stored state with broken entries left out: a video id goes into the player's page, so only real ones pass */
export const normalizeTalks = (value: unknown): TalksState => {
    if (!isRecord(value)) return EMPTY_TALKS;
    const text = (v: unknown) => (typeof v === 'string' ? v : '');
    const byVideo = <T,>(record: unknown, valid: (v: any) => boolean) =>
        Object.fromEntries(Object.entries(isRecord(record) ? record : {}).filter(([id, v]) => isVideoId(id) && valid(v))) as Record<string, T>;
    const series = (Array.isArray(value.series) ? value.series : [])
        .filter((s: unknown) => isRecord(s) && typeof s.id === 'string' && Array.isArray(s.items))
        .map((s: any): TalkSeries => ({
            ...s,
            title: text(s.title),
            items: s.items
                .filter((item: unknown) => isRecord(item) && isVideoId(item.videoId))
                .map((item: any) => ({ ...item, title: text(item.title), thumbnail: text(item.thumbnail), seconds: Number(item.seconds) || 0 })),
        }))
        .filter((s: TalkSeries) => s.items.length > 0);
    const notes = byVideo<TalkNote[]>(value.notes, Array.isArray);
    for (const id of Object.keys(notes)) {
        notes[id] = notes[id].filter(n => isRecord(n) && typeof n.id === 'string' && typeof n.text === 'string' && typeof n.at === 'number');
    }
    return {
        series,
        watched: byVideo(value.watched, v => typeof v === 'number'),
        positions: byVideo(value.positions, v => typeof v === 'number'),
        notes,
        updatedAt: Number(value.updatedAt) || 0,
    };
};

export const loadLocalTalks = async (): Promise<TalksState> => {
    try {
        const stored = await AsyncStorage.getItem(STORAGE_KEY);
        if (stored) return normalizeTalks(JSON.parse(stored));
    } catch { }
    return EMPTY_TALKS;
};

export const saveLocalTalks = (state: TalksState) =>
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => { });

const remoteRef = (uid: string) => doc(db, 'users', uid, 'data', 'talks');

export const loadRemoteTalks = async (uid: string): Promise<TalksState | null> => {
    const snapshot = await getDoc(remoteRef(uid));
    return snapshot.exists() ? normalizeTalks(snapshot.data()) : null;
};

export const saveRemoteTalks = (uid: string, state: TalksState) => setDoc(remoteRef(uid), state);

/** Sends the device's talks to the account when they are the newer copy */
export const pushNewerTalks = async (uid: string) => {
    const [local, remote] = await Promise.all([loadLocalTalks(), loadRemoteTalks(uid)]);
    if (local.updatedAt > (remote?.updatedAt ?? 0)) await saveRemoteTalks(uid, local);
};

/** Removes a series, with the notes, watched marks and positions of its videos that no other series holds */
export const removeSeries = (state: TalksState, seriesId: string): TalksState => {
    const series = state.series.filter(s => s.id !== seriesId);
    const kept = new Set(series.flatMap(s => s.items.map(item => item.videoId)));
    const prune = <T,>(record: Record<string, T>) =>
        Object.fromEntries(Object.entries(record).filter(([videoId]) => kept.has(videoId))) as Record<string, T>;
    return { ...state, series, watched: prune(state.watched), positions: prune(state.positions), notes: prune(state.notes) };
};

/** The first video of a series not watched yet, else its first */
export const nextVideo = (series: TalkSeries, state: TalksState) =>
    series.items.find(item => !state.watched[item.videoId]) ?? series.items[0];

export const watchedCount = (series: TalkSeries, state: TalksState) =>
    series.items.filter(item => state.watched[item.videoId]).length;

/**
 * How far a playlist got: its watched videos, and the share of its running time behind the user, where a video
 * left halfway counts its place. With no durations known the share falls back to the watched count.
 */
export const seriesProgress = (series: TalkSeries, state: TalksState) => {
    let total = 0;
    let seen = 0;
    for (const item of series.items) {
        if (!(item.seconds > 0)) continue;
        total += item.seconds;
        seen += state.watched[item.videoId] ? item.seconds : Math.min(item.seconds, state.positions[item.videoId] ?? 0);
    }
    const done = watchedCount(series, state);
    const count = series.items.length;
    const share = total > 0 ? seen / total : count ? done / count : 0;
    return { done, count, share, left: total > 0 ? total - seen : null };
};

/** "1:02:03" or "12:03" */
export const formatClock = (seconds: number) => {
    const s = Math.max(0, Math.floor(seconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};
