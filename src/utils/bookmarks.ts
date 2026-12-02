import { Bookmark } from '@/types';
import { matchesSearch } from './searchFold';

/** Longest note a verse can have */
export const NOTE_MAX_LENGTH = 2000;
/** Verse text kept with a bookmark, for the list without loading the Quran data */
export const BOOKMARK_TEXT_LENGTH = 200;

const verseKey = (surahNumber: number, verseNumber: number) => `${surahNumber}:${verseNumber}`;
export const bookmarkKey = (bookmark: Pick<Bookmark, 'surahNumber' | 'verseNumber'>) =>
    verseKey(bookmark.surahNumber, bookmark.verseNumber);

/** When the bookmark (or its note) last changed */
const stampOf = (bookmark: Bookmark) => bookmark.updatedAt ?? bookmark.createdAt ?? 0;

/** Trimmed and capped note; empty means no note */
export const cleanNote = (note: string | undefined): string => (note ?? '').trim().slice(0, NOTE_MAX_LENGTH);

export const shortenVerseText = (text: string): string =>
    text.length > BOOKMARK_TEXT_LENGTH ? `${text.substring(0, BOOKMARK_TEXT_LENGTH).trimEnd()}...` : text;

/** Firestore rejects undefined fields: only the fields that have a value, an empty note dropped */
const tidy = (bookmark: Bookmark): Bookmark => {
    const { note, updatedAt, ...rest } = bookmark;
    const cleaned = cleanNote(note);
    return {
        ...rest,
        ...(cleaned ? { note: cleaned } : {}),
        ...(updatedAt !== undefined ? { updatedAt } : {}),
    };
};

/** Two bookmarks of the same verse as one: first saved time and id, newest fields, the newest non-empty note */
const combine = (a: Bookmark, b: Bookmark): Bookmark => {
    const [older, newer] = stampOf(a) <= stampOf(b) ? [a, b] : [b, a];
    const [first] = (a.createdAt ?? 0) <= (b.createdAt ?? 0) ? [a, b] : [b, a];
    // A note is never lost to a copy without one
    const note = cleanNote(newer.note) || cleanNote(older.note);
    const updatedAt = Math.max(stampOf(a), stampOf(b));
    return tidy({ ...newer, id: first.id, createdAt: first.createdAt, note, updatedAt });
};

/**
 * Bookmarks of all lists as one, one per verse (old data could hold duplicates), in the order they were first saved.
 * Used to read stored lists and to fold the device's bookmarks into the account's on sign-in.
 */
export const mergeBookmarks = (...lists: (Bookmark[] | undefined)[]): Bookmark[] => {
    const byVerse = new Map<string, Bookmark>();
    for (const bookmark of lists.flatMap(list => list ?? [])) {
        if (!bookmark || !bookmark.surahNumber || !bookmark.verseNumber) continue;
        const key = bookmarkKey(bookmark);
        const existing = byVerse.get(key);
        byVerse.set(key, existing ? combine(existing, bookmark) : tidy(bookmark));
    }
    return [...byVerse.values()].sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
};

export const findBookmark = (list: Bookmark[], surahNumber: number, verseNumber: number): Bookmark | undefined =>
    list.find(b => b.surahNumber === surahNumber && b.verseNumber === verseNumber);

export interface VerseInfo {
    surahNumber: number;
    verseNumber: number;
    surahName: string;
    verseText: string;
}

export const createBookmark = (verse: VerseInfo, now: number, note?: string): Bookmark =>
    tidy({
        id: `${verse.surahNumber}-${verse.verseNumber}-${now}`,
        surahNumber: verse.surahNumber,
        verseNumber: verse.verseNumber,
        surahName: verse.surahName,
        verseText: shortenVerseText(verse.verseText),
        createdAt: now,
        note,
    });

/** Adds a bookmark for the verse; an existing one is kept (with its note) */
export const withBookmark = (list: Bookmark[], verse: VerseInfo, now: number, note?: string): Bookmark[] =>
    findBookmark(list, verse.surahNumber, verse.verseNumber) ? list : [...list, createBookmark(verse, now, note)];

export const withoutBookmark = (list: Bookmark[], surahNumber: number, verseNumber: number): Bookmark[] =>
    list.filter(b => b.surahNumber !== surahNumber || b.verseNumber !== verseNumber);

/** Puts a removed bookmark back as it was (undo) */
export const withRestoredBookmark = (list: Bookmark[], bookmark: Bookmark): Bookmark[] =>
    mergeBookmarks(withoutBookmark(list, bookmark.surahNumber, bookmark.verseNumber), [bookmark]);

/**
 * Sets the verse's note, bookmarking the verse when it isn't yet. An empty note removes the note and keeps the bookmark.
 * `verse` gives the surah name and text for a new bookmark; without it a missing bookmark isn't created.
 */
export const withNote = (list: Bookmark[], surahNumber: number, verseNumber: number, note: string, now: number, verse?: VerseInfo): Bookmark[] => {
    const cleaned = cleanNote(note);
    const existing = findBookmark(list, surahNumber, verseNumber);
    if (!existing) {
        if (!verse) return list;
        return [...list, createBookmark(verse, now, cleaned)];
    }
    if (cleanNote(existing.note) === cleaned) return list;
    return list.map(b => (b === existing ? tidy({ ...b, note: cleaned, updatedAt: now }) : b));
};

export const sameBookmarks = (a: Bookmark[], b: Bookmark[]): boolean =>
    a.length === b.length &&
    a.every((item, i) =>
        bookmarkKey(item) === bookmarkKey(b[i]) && (item.note ?? '') === (b[i].note ?? '') && item.createdAt === b[i].createdAt);

export type BookmarkSort = 'mushaf' | 'newest';

export const sortBookmarks = (list: Bookmark[], sort: BookmarkSort): Bookmark[] =>
    [...list].sort(sort === 'newest'
        ? (a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)
        : (a, b) => a.surahNumber - b.surahNumber || a.verseNumber - b.verseNumber);

/** Bookmarks matching the search in the surah name, the note or the verse text; `notedOnly` keeps the ones with a note */
export const filterBookmarks = (
    list: Bookmark[],
    query: string,
    notedOnly: boolean,
    surahNameOf: (surahNumber: number) => string,
): Bookmark[] =>
    list.filter(b =>
        (!notedOnly || !!b.note) &&
        matchesSearch(query, [surahNameOf(b.surahNumber), `${b.verseNumber}`, b.note ?? '', b.verseText ?? '']));

/** Bookmarks in Mushaf order, grouped by surah */
export const groupBySurah = (list: Bookmark[]): { surahNumber: number; items: Bookmark[] }[] => {
    const groups: { surahNumber: number; items: Bookmark[] }[] = [];
    for (const bookmark of sortBookmarks(list, 'mushaf')) {
        const last = groups[groups.length - 1];
        if (last && last.surahNumber === bookmark.surahNumber) last.items.push(bookmark);
        else groups.push({ surahNumber: bookmark.surahNumber, items: [bookmark] });
    }
    return groups;
};
