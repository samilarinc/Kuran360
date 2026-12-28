import { Platform } from 'react-native';
import { matchesSearch } from '@/utils/searchFold';

/**
 * Hadiths by topic, built by scripts/build_hadith.py into public/hadith-data/<language>/ and served from kuran360.com.
 * The index (topics and every hadith's title) is loaded once; a hadith's full text comes with its chunk when opened.
 */

export type HadithLanguage = 'tr' | 'en';

export interface HadithTopic {
    id: number;
    /** 0 for a root topic */
    parentId: number;
    title: string;
    /** Hadiths in the topic and everything under it */
    count: number;
}

export interface HadithSummary {
    id: number;
    title: string;
}

export interface Hadith {
    id: number;
    text: string;
    arabic: string;
    /** Who recorded it, e.g. "Buhârî rivayet etmiştir" */
    attribution: string;
    grade: string;
    explanation: string;
    lessons: string[];
}

export interface HadithIndex {
    topics: Map<number, HadithTopic>;
    /** Subtopics by parent id, in the source's order; 0 lists the roots */
    children: Map<number, HadithTopic[]>;
    hadiths: HadithSummary[];
    byTopic: Map<number, HadithSummary[]>;
    chunkSize: number;
}

export interface RawHadithIndex {
    chunkSize: number;
    topics: [id: number, parentId: number, title: string][];
    hadiths: [id: number, title: string, topicIds: number[]][];
}

export const HADITH_SOURCE_NAME = 'HadeethEnc.com';

export const hadithLanguage = (language: string): HadithLanguage => (language === 'en' ? 'en' : 'tr');

export const hadithSourceUrl = (language: HadithLanguage): string => `https://hadeethenc.com/${language}/home`;

/** The whole hadith as a message: Arabic, translation, who recorded it with its grade, and its address */
export const buildHadithText = (hadith: Hadith): string => [
    // Right-to-left embedding, so the Arabic keeps its order inside a left-to-right message
    `\u202B${hadith.arabic}\u202C`,
    hadith.text,
    `${hadith.attribution}\n${hadith.grade}`,
    `https://kuran360.com/hadisler/${hadith.id}`,
].join('\n\n');

const BASE_URL = Platform.OS === 'web' ? '' : 'https://kuran360.com';

export const parseHadithIndex = (raw: RawHadithIndex): HadithIndex => {
    const topics = new Map<number, HadithTopic>();
    const children = new Map<number, HadithTopic[]>();
    for (const [id, parentId, title] of raw.topics) {
        const topic = { id, parentId, title, count: 0 };
        topics.set(id, topic);
        children.set(parentId, [...(children.get(parentId) ?? []), topic]);
    }
    const byTopic = new Map<number, HadithSummary[]>();
    const hadiths = raw.hadiths.map(([id, title, topicIds]) => {
        const hadith = { id, title };
        // A hadith may sit in two subtopics of one topic, so the topics above are gathered before it is counted
        const above = new Set<number>();
        for (const topicId of topicIds) {
            for (let topic = topics.get(topicId); topic && !above.has(topic.id); topic = topics.get(topic.parentId)) above.add(topic.id);
        }
        for (const topicId of above) {
            topics.get(topicId)!.count++;
            const list = byTopic.get(topicId);
            if (list) list.push(hadith);
            else byTopic.set(topicId, [hadith]);
        }
        return hadith;
    });
    return { topics, children, hadiths, byTopic, chunkSize: raw.chunkSize };
};

const fetchJson = async <T>(path: string): Promise<T> => {
    const response = await fetch(`${BASE_URL}/hadith-data/${path}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
};

const requests = new Map<string, Promise<unknown>>();

/** One request per file for the whole session; a failed one is forgotten, so a retry asks again */
const once = <T>(path: string, load: () => Promise<T>): Promise<T> => {
    let request = requests.get(path) as Promise<T> | undefined;
    if (!request) {
        request = load();
        requests.set(path, request);
        request.catch(() => requests.delete(path));
    }
    return request;
};

export const getHadithIndex = (language: HadithLanguage): Promise<HadithIndex> => {
    const path = `${language}/index.json`;
    return once(path, async () => parseHadithIndex(await fetchJson<RawHadithIndex>(path)));
};

/** Null when this language has no such hadith. */
export const getHadith = async (language: HadithLanguage, id: number): Promise<Hadith | null> => {
    const index = await getHadithIndex(language);
    const position = index.hadiths.findIndex(hadith => hadith.id === id);
    if (position < 0) return null;
    const path = `${language}/${Math.floor(position / index.chunkSize)}.json`;
    const chunk = await once(path, () => fetchJson<Hadith[]>(path));
    return chunk.find(hadith => hadith.id === id) ?? null;
};

export type DailyHadith = HadithSummary & Pick<Hadith, 'attribution' | 'grade'>;

/** Days since the epoch in local time, so the pick changes at local midnight */
const localDayNumber = (date: Date) => Math.floor((date.getTime() - date.getTimezoneOffset() * 60_000) / 86_400_000);

export const pickDailyHadith = <T>(hadiths: T[], date: Date): T | null =>
    (hadiths.length > 0 ? hadiths[localDayNumber(date) % hadiths.length] : null);

/** The day's hadith, from the hand-picked list in scripts/build_hadith.py */
export const getDailyHadith = async (language: HadithLanguage, date: Date): Promise<DailyHadith | null> => {
    const path = `${language}/daily.json`;
    return pickDailyHadith(await once(path, () => fetchJson<DailyHadith[]>(path)), date);
};

export const searchHadiths = (hadiths: HadithSummary[], query: string): HadithSummary[] =>
    hadiths.filter(hadith => matchesSearch(query, [hadith.title]));
