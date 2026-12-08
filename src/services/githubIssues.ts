/**
 * The open issues of github.com/samilarinc/Kuran360, shown on the Roadmap screen, and the link that opens a new one.
 * The repo is public, so no token: the anonymous API allows 60 requests an hour per IP, hence the cache.
 *
 * Labels: `area:<RoadmapArea>` puts an issue under a topic filter; `bug` and `enhancement` set its kind.
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import type { RoadmapArea } from '@/data/roadmap';

export const REPO_URL = 'https://github.com/samilarinc/Kuran360';
const API_URL = 'https://api.github.com/repos/samilarinc/Kuran360/issues?state=open&per_page=50&sort=updated';
const CACHE_KEY = 'roadmap.githubIssues.v1';
const CACHE_MS = 60 * 60 * 1000;

const AREAS: RoadmapArea[] = [
    'quran', 'listening', 'prayer', 'calendar', 'tafsir', 'dua', 'account', 'platform', 'design', 'infra',
];

export type IssueKind = 'bug' | 'idea';

export interface RoadmapIssue {
    number: number;
    title: string;
    url: string;
    kind: IssueKind;
    area: RoadmapArea | null;
    /** YYYY-MM-DD */
    updated: string;
    comments: number;
}

interface CachedIssues {
    at: number;
    issues: RoadmapIssue[];
}

export const toRoadmapIssues = (raw: any[]): RoadmapIssue[] =>
    raw
        .filter((i) => i && !i.pull_request)
        .map((i) => {
            const labels: string[] = (i.labels ?? []).map((l: any) => String(typeof l === 'string' ? l : l?.name ?? ''));
            const area = labels
                .map((l) => (l.startsWith('area:') ? l.slice(5) : ''))
                .find((a): a is RoadmapArea => AREAS.includes(a as RoadmapArea));
            return {
                number: i.number,
                title: String(i.title ?? ''),
                url: String(i.html_url ?? `${REPO_URL}/issues/${i.number}`),
                kind: labels.includes('bug') ? 'bug' : 'idea',
                area: area ?? null,
                updated: String(i.updated_at ?? '').slice(0, 10),
                comments: Number(i.comments ?? 0),
            } as RoadmapIssue;
        });

const readCache = async (): Promise<CachedIssues | null> => {
    try {
        const stored = await AsyncStorage.getItem(CACHE_KEY);
        return stored ? (JSON.parse(stored) as CachedIssues) : null;
    } catch {
        return null;
    }
};

/** The open issues, from the cache while it is fresh; the stale cache when GitHub can't be reached; else null */
export const fetchRoadmapIssues = async (): Promise<RoadmapIssue[] | null> => {
    const cached = await readCache();
    if (cached && Date.now() - cached.at < CACHE_MS) return cached.issues;
    try {
        const res = await fetch(API_URL, { headers: { Accept: 'application/vnd.github+json' } });
        if (!res.ok) throw new Error(`GitHub ${res.status}`);
        const issues = toRoadmapIssues(await res.json());
        AsyncStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), issues })).catch(() => { });
        return issues;
    } catch {
        return cached?.issues ?? null;
    }
};

/** A new-issue page, its body started with the app's version and platform */
export const newIssueUrl = (kind: IssueKind, bodyIntro: string) => {
    const env = `${Constants.expoConfig?.version ?? ''} · ${Platform.OS} ${String(Platform.Version ?? '')}`.trim();
    const params = [
        `labels=${kind === 'bug' ? 'bug' : 'enhancement'}`,
        `body=${encodeURIComponent(`${bodyIntro}\n\n\n---\nKuran360 ${env}`)}`,
    ];
    return `${REPO_URL}/issues/new?${params.join('&')}`;
};
