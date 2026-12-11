import { mergeHatim, mergePersonalHatims, normalizePersonalHatims, PersonalHatim, PersonalHatimsState } from '@/services/personalHatimMerge';
import { stableJson } from '@/services/fastingKazaMerge';

const hatim = (id: string, fields: Partial<PersonalHatim> = {}): PersonalHatim => ({
    id, title: id, startedAt: '2026-12-01', read: 0, createdAt: 100, ...fields,
});
const state = (hatims: PersonalHatim[], deleted: Record<string, number> = {}): PersonalHatimsState => ({ hatims, deleted });

describe('mergePersonalHatims', () => {
    it('keeps hatims started on either device, newest first', () => {
        const merged = mergePersonalHatims(state([hatim('a', { createdAt: 1 })]), state([hatim('b', { createdAt: 2 })]));
        expect(merged.hatims.map(h => h.id)).toEqual(['b', 'a']);
    });

    it('does not bring back a hatim deleted on the other side', () => {
        const local = state([hatim('a', { read: 40, readAt: 500 }), hatim('b')]);
        const remote = state([hatim('b')], { a: 300 });
        const merged = mergePersonalHatims(local, remote);
        expect(merged.hatims.map(h => h.id)).toEqual(['b']);
        expect(merged.deleted).toEqual({ a: 300 });
        // ...the other way round too
        expect(mergePersonalHatims(remote, local).hatims.map(h => h.id)).toEqual(['b']);
    });

    it('unions the deleted ids, the first deletion time kept', () => {
        expect(mergePersonalHatims(state([], { a: 5, b: 1 }), state([], { a: 3, c: 2 })).deleted).toEqual({ a: 3, b: 1, c: 2 });
    });

    it('is the same both ways round once times differ, and settles', () => {
        const local = state([hatim('a', { read: 30, readAt: 10 }), hatim('c', { createdAt: 300 })], { x: 1 });
        const remote = state([hatim('a', { read: 12, readAt: 20, title: 'New', editedAt: 200 }), hatim('b', { createdAt: 200 })]);
        const once = mergePersonalHatims(local, remote);
        expect(stableJson(once)).toBe(stableJson(mergePersonalHatims(remote, local)));
        expect(stableJson(mergePersonalHatims(once, remote))).toBe(stableJson(once));
        expect(stableJson(mergePersonalHatims(once, once))).toBe(stableJson(once));
    });
});

describe('mergeHatim', () => {
    it('takes the larger page count, so pages read on two devices are not lost', () => {
        const merged = mergeHatim(hatim('a', { read: 50, readAt: 10 }), hatim('a', { read: 21, readAt: 20 }));
        expect(merged.read).toBe(50);
        expect(merged.readAt).toBe(20);
    });

    it('keeps a lowering by hand against the other side\'s older reading', () => {
        const corrected = hatim('a', { read: 10, readAt: 30, correctedAt: 30 });
        expect(mergeHatim(hatim('a', { read: 50, readAt: 20 }), corrected).read).toBe(10);
        expect(mergeHatim(corrected, hatim('a', { read: 50, readAt: 20 })).read).toBe(10);
        // ...but reading on the other side after the correction counts
        expect(mergeHatim(hatim('a', { read: 51, readAt: 40 }), corrected).read).toBe(51);
        // ...and the later of two corrections wins
        expect(mergeHatim(hatim('a', { read: 5, readAt: 25, correctedAt: 25 }), corrected).read).toBe(10);
    });

    it('takes title and deadline from the side edited later, the account on a tie', () => {
        const local = hatim('a', { title: 'Mine', deadline: '2027-03-01', editedAt: 200 });
        const remote = hatim('a', { title: 'Theirs', editedAt: 100 });
        expect(mergeHatim(local, remote)).toMatchObject({ title: 'Mine', deadline: '2027-03-01', editedAt: 200 });
        expect(mergeHatim(hatim('a', { title: 'Mine' }), hatim('a', { title: 'Theirs' })).title).toBe('Theirs');
        expect(mergeHatim(local, { ...remote, editedAt: 300 })).not.toHaveProperty('deadline');
    });
});

describe('normalizePersonalHatims', () => {
    it('drops broken entries and fills missing fields', () => {
        const normalized = normalizePersonalHatims({
            hatims: [null, { title: 'no id' }, { id: 'a', read: 12.4, createdAt: 'x' }],
            deleted: { b: 5, c: 'x' },
        });
        expect(normalized).toEqual({
            hatims: [{ id: 'a', title: '', startedAt: '', read: 12, createdAt: 0 }],
            deleted: { b: 5 },
        });
        expect(normalizePersonalHatims(undefined)).toEqual({ hatims: [], deleted: {} });
    });
});
