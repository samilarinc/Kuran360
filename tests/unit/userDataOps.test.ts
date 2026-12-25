import { applyUserDataOps, duaFromRequest, UserDataChange, UserDataLists } from '@/utils/userDataOps';
import { createBookmark } from '@/utils/bookmarks';

const verse = (surahNumber: number, verseNumber: number) => ({ surahNumber, verseNumber, surahName: 'S', verseText: 't' });
const dua = (id: string) => ({ id, person: 'p', topic: 't', isChecked: false, isPersonal: true, createdAt: 1 });
const apply = (lists: Partial<UserDataLists>, ...changes: UserDataChange[]) =>
    applyUserDataOps({ bookmarks: [], duaList: [], ...lists }, changes.map((change, i) => ({ ...change, id: `${i}` })));
const keys = (lists: UserDataLists) => lists.bookmarks.map(b => `${b.surahNumber}:${b.verseNumber}`);

describe('pending bookmark changes', () => {
    const old = createBookmark(verse(1, 1), 10);
    const elsewhere = createBookmark(verse(2, 2), 20);

    it('keep what other devices added meanwhile', () => {
        const result = apply({ bookmarks: [old, elsewhere] }, { type: 'addBookmark', bookmark: createBookmark(verse(3, 3), 30) });
        expect(keys(result)).toEqual(['1:1', '2:2', '3:3']);
    });

    it('remove only the bookmark the user saw', () => {
        const remove: UserDataChange = { type: 'removeBookmark', surahNumber: 1, verseNumber: 1, seen: 10 };
        expect(keys(apply({ bookmarks: [old, elsewhere] }, remove))).toEqual(['2:2']);
        // A note written on it elsewhere keeps it
        expect(keys(apply({ bookmarks: [{ ...old, note: 'new', updatedAt: 40 }] }, remove))).toEqual(['1:1']);
    });

    it('do not bring back a bookmark removed elsewhere, nor overwrite a newer note', () => {
        const note: UserDataChange = { type: 'setNote', surahNumber: 1, verseNumber: 1, note: 'mine', seen: 10, at: 50 };
        expect(apply({ bookmarks: [] }, note).bookmarks).toEqual([]);
        expect(apply({ bookmarks: [old] }, note).bookmarks[0].note).toBe('mine');
        expect(apply({ bookmarks: [{ ...old, note: 'theirs', updatedAt: 40 }] }, note).bookmarks[0].note).toBe('theirs');
    });
});

describe('pending dua changes', () => {
    it('change single items of the latest list', () => {
        const result = apply(
            { duaList: [dua('a'), dua('b'), dua('c')] },
            { type: 'updateDua', duaId: 'a', updates: { isChecked: true } },
            { type: 'deleteDua', duaId: 'b' },
            { type: 'updateDua', duaId: 'gone', updates: { isChecked: true } },
        );
        expect(result.duaList.map(d => [d.id, d.isChecked])).toEqual([['a', true], ['c', false]]);
    });

    it('add an accepted request once', () => {
        const request = { id: 'r1', requesterName: 'n', topic: 't' };
        const result = apply(
            {},
            { type: 'addDua', dua: duaFromRequest(request, 1), requestId: 'r1' },
            { type: 'addDua', dua: duaFromRequest(request, 2), requestId: 'r1' },
        );
        expect(result.duaList).toHaveLength(1);
    });
});
