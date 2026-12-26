/**
 * Changes to the account's bookmarks and dua list, kept as records of what the user did until the account has them.
 * They are applied to the account's latest copy (in a transaction), never written as a whole list from a cached copy,
 * so what other devices changed meanwhile stays. Pure, so they can be tested on their own.
 */
import { Bookmark, DuaItem } from '@/types';
import { cleanNote, findBookmark, mergeBookmarks, withNote, withoutBookmark } from './bookmarks';

/** `seen` is the bookmark's last change as the user saw it: a newer one made elsewhere is not overwritten */
export type UserDataChange =
    | { type: 'addBookmark'; bookmark: Bookmark }
    | { type: 'removeBookmark'; surahNumber: number; verseNumber: number; seen: number }
    | { type: 'setNote'; surahNumber: number; verseNumber: number; note: string; seen: number; at: number }
    | { type: 'addDua'; dua: DuaItem; requestId?: string }
    | { type: 'updateDua'; duaId: string; updates: Partial<DuaItem> }
    | { type: 'deleteDua'; duaId: string };

export type UserDataOp = UserDataChange & { id: string };

export interface UserDataLists {
    bookmarks: Bookmark[];
    duaList: DuaItem[];
}

export const bookmarkStamp = (bookmark: Bookmark) => bookmark.updatedAt ?? bookmark.createdAt ?? 0;

/** Which of the two lists the changes touch */
export const touchedLists = (ops: UserDataOp[]) => ({
    bookmarks: ops.some(op => op.type === 'addBookmark' || op.type === 'removeBookmark' || op.type === 'setNote'),
    duaList: ops.some(op => op.type === 'addDua' || op.type === 'updateDua' || op.type === 'deleteDua'),
});

const applyOp = ({ bookmarks, duaList }: UserDataLists, op: UserDataOp): UserDataLists => {
    switch (op.type) {
        case 'addBookmark':
            return { bookmarks: mergeBookmarks(bookmarks, [op.bookmark]), duaList };
        case 'removeBookmark': {
            const existing = findBookmark(bookmarks, op.surahNumber, op.verseNumber);
            if (!existing || bookmarkStamp(existing) > op.seen) return { bookmarks, duaList };
            return { bookmarks: withoutBookmark(bookmarks, op.surahNumber, op.verseNumber), duaList };
        }
        case 'setNote': {
            // A bookmark removed elsewhere stays removed
            const existing = findBookmark(bookmarks, op.surahNumber, op.verseNumber);
            if (!existing || (bookmarkStamp(existing) > op.seen && cleanNote(existing.note))) return { bookmarks, duaList };
            return { bookmarks: withNote(bookmarks, op.surahNumber, op.verseNumber, op.note, op.at), duaList };
        }
        case 'addDua':
            return { bookmarks, duaList: duaList.some(d => d.id === op.dua.id) ? duaList : [...duaList, op.dua] };
        case 'updateDua':
            return { bookmarks, duaList: duaList.map(d => (d.id === op.duaId ? { ...d, ...op.updates } : d)) };
        case 'deleteDua':
            return { bookmarks, duaList: duaList.filter(d => d.id !== op.duaId) };
    }
};

export const applyUserDataOps = (lists: UserDataLists, ops: UserDataOp[]): UserDataLists => ops.reduce(
    (current, op) => applyOp(current, op),
    // Old data can hold one verse twice: a change is made to them as one
    touchedLists(ops).bookmarks ? { ...lists, bookmarks: mergeBookmarks(lists.bookmarks) } : lists,
);

/** The dua an accepted request becomes; its id comes from the request, so accepting twice adds it once */
export const duaFromRequest = (request: { id: string; requesterName: string; topic: string }, now: number): DuaItem => ({
    id: `request-${request.id}`,
    person: request.requesterName,
    topic: request.topic,
    isChecked: false,
    isPersonal: false,
    createdAt: now,
});

export const addBookmarkChanges = (list: Bookmark[]): UserDataChange[] =>
    mergeBookmarks(list).map(bookmark => ({ type: 'addBookmark', bookmark }));

