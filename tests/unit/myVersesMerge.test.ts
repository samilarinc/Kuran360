import { addToMyVerses, listMyVerses, mergeMyVerses, MyVersesState, normalizeMyVerses, removeFromMyVerses } from '@/services/myVersesMerge';

const kursi = { surah: 2, from: 255, to: 255 };
const amenerrasulu = { surah: 2, from: 285, to: 286 };
const ids = (state: MyVersesState) => listMyVerses(state).map(e => `${e.surah}:${e.from}-${e.to}`);

describe('my verses', () => {
    it('lists passages in the order they were added, each once', () => {
        let state = addToMyVerses({}, amenerrasulu, 1);
        state = addToMyVerses(state, kursi, 2);
        expect(addToMyVerses(state, amenerrasulu, 3)).toBe(state);
        expect(ids(state)).toEqual(['2:285-286', '2:255-255']);
    });

    it('puts a removed passage back in its place', () => {
        const state = addToMyVerses(addToMyVerses({}, kursi, 1), amenerrasulu, 2);
        const removed = removeFromMyVerses(state, kursi, 3);
        expect(ids(removed)).toEqual(['2:285-286']);
        expect(ids(addToMyVerses(removed, kursi, 4, 1))).toEqual(['2:255-255', '2:285-286']);
    });

    it('merges lists made on two devices the same way on both', () => {
        const a = addToMyVerses({}, kursi, 1);
        const b = addToMyVerses(addToMyVerses({}, amenerrasulu, 2), kursi, 5);
        expect(ids(mergeMyVerses(a, b))).toEqual(['2:285-286', '2:255-255']);
        expect(mergeMyVerses(a, b)).toEqual(mergeMyVerses(b, a));
    });

    it('does not bring back a passage removed on another device, but keeps one added again later', () => {
        const old = addToMyVerses({}, kursi, 1);
        const removed = removeFromMyVerses(old, kursi, 2);
        expect(ids(mergeMyVerses(old, removed))).toEqual([]);
        expect(ids(mergeMyVerses(addToMyVerses(removed, kursi, 3), removed))).toEqual(['2:255-255']);
    });

    it('a change counts as newer even when the clock went back', () => {
        const old = addToMyVerses({}, kursi, 100);
        expect(ids(mergeMyVerses(removeFromMyVerses(old, kursi, 50), old))).toEqual([]);
    });

    it('drops broken entries from a stored copy', () => {
        const good = addToMyVerses({}, kursi, 1);
        expect(normalizeMyVerses({
            ...good, a: null, b: { ...kursi, surah: 115, addedAt: 1, changedAt: 1 }, c: { surah: 1, from: 3, to: 2, addedAt: 1, changedAt: 1 }, d: kursi,
        })).toEqual(good);
        expect(normalizeMyVerses('x')).toEqual({});
    });
});
