import {
    mergeBookmarks, withNote, withBookmark, withoutBookmark, withRestoredBookmark, filterBookmarks, groupBySurah,
    sortBookmarks, NOTE_MAX_LENGTH, BOOKMARK_TEXT_LENGTH,
} from '@/utils/bookmarks';
import type { Bookmark } from '@/types';

const mark = (surahNumber: number, verseNumber: number, createdAt: number, extra: Partial<Bookmark> = {}): Bookmark => ({
    id: `${surahNumber}-${verseNumber}-${createdAt}`,
    surahNumber,
    verseNumber,
    surahName: `Surah ${surahNumber}`,
    verseText: `text ${surahNumber}:${verseNumber}`,
    createdAt,
    ...extra,
});

const verse = { surahNumber: 2, verseNumber: 255, surahName: 'Bakara', verseText: 'Allah, O’ndan başka ilah yoktur' };

describe('mergeBookmarks', () => {
    it('keeps one bookmark per verse, the first saved id and time', () => {
        const merged = mergeBookmarks([mark(2, 255, 10), mark(1, 1, 5), mark(2, 255, 20)]);
        expect(merged).toHaveLength(2);
        expect(merged.map(b => b.id)).toEqual(['1-1-5', '2-255-10']);
    });

    it('keeps the newer note when both copies have one', () => {
        const local = [mark(2, 255, 10, { note: 'new', updatedAt: 50 })];
        const remote = [mark(2, 255, 10, { note: 'old', updatedAt: 30 })];
        expect(mergeBookmarks(remote, local)[0].note).toBe('new');
        expect(mergeBookmarks(local, remote)[0].note).toBe('new');
    });

    it('never loses a note to a copy without one', () => {
        const merged = mergeBookmarks([mark(2, 255, 40)], [mark(2, 255, 10, { note: 'kept' })]);
        expect(merged[0].note).toBe('kept');
        expect(merged[0].createdAt).toBe(10);
    });

    it('drops empty notes and undefined fields (Firestore rejects them)', () => {
        const [b] = mergeBookmarks([mark(1, 1, 1, { note: '   ', updatedAt: undefined })]);
        expect('note' in b).toBe(false);
        expect('updatedAt' in b).toBe(false);
    });
});

describe('withNote', () => {
    it('creates the bookmark when the verse has none', () => {
        const list = withNote([], 2, 255, ' my note ', 100, verse);
        expect(list).toHaveLength(1);
        expect(list[0]).toMatchObject({ surahNumber: 2, verseNumber: 255, note: 'my note', createdAt: 100 });
    });

    it('removes the note but keeps the bookmark on an empty note', () => {
        const list = withNote([mark(2, 255, 1, { note: 'x' })], 2, 255, '', 100);
        expect(list).toHaveLength(1);
        expect(list[0].note).toBeUndefined();
        expect(list[0].updatedAt).toBe(100);
    });

    it('caps the note length', () => {
        const list = withNote([mark(2, 255, 1)], 2, 255, 'a'.repeat(NOTE_MAX_LENGTH + 50), 100);
        expect(list[0].note).toHaveLength(NOTE_MAX_LENGTH);
    });
});

describe('add, remove, undo', () => {
    it('does not add a second bookmark for the same verse and shortens the text', () => {
        const once = withBookmark([], { ...verse, verseText: 'x'.repeat(500) }, 1);
        expect(withBookmark(once, verse, 2)).toBe(once);
        expect(once[0].verseText.length).toBe(BOOKMARK_TEXT_LENGTH + 3);
    });

    it('restores a removed bookmark with its note and time', () => {
        const original = mark(2, 255, 7, { note: 'n' });
        const restored = withRestoredBookmark(withoutBookmark([original, mark(1, 1, 3)], 2, 255), original);
        expect(restored.find(b => b.verseNumber === 255)).toMatchObject({ note: 'n', createdAt: 7 });
    });
});

describe('list views', () => {
    const list = [mark(2, 255, 30, { note: 'Ayetel kürsi' }), mark(1, 1, 20), mark(2, 3, 10)];
    const surahName = (n: number) => (n === 1 ? 'Fâtiha' : 'Bakara');

    it('sorts in Mushaf order or newest first', () => {
        expect(sortBookmarks(list, 'mushaf').map(b => b.verseNumber)).toEqual([1, 3, 255]);
        expect(sortBookmarks(list, 'newest').map(b => b.verseNumber)).toEqual([255, 1, 3]);
    });

    it('groups by surah', () => {
        expect(groupBySurah(list).map(g => [g.surahNumber, g.items.length])).toEqual([[1, 1], [2, 2]]);
    });

    it('filters by surah name, note and noted only', () => {
        expect(filterBookmarks(list, 'fatiha', false, surahName)).toHaveLength(1);
        expect(filterBookmarks(list, 'kursi', false, surahName)).toHaveLength(1);
        expect(filterBookmarks(list, '', true, surahName).map(b => b.verseNumber)).toEqual([255]);
    });
});
