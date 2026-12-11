jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(() => Promise.resolve(null)), setItem: jest.fn(() => Promise.resolve()) }));
jest.mock('@/services/kazaTracker', () => ({ updateKaza: jest.fn() }));

import {
    createPersonalHatim, deletePersonalHatim, getPersonalHatims, getPersonalHatimsState, markPersonalHatimPage, mergeRemotePersonalHatims,
    onPersonalHatimsWrite, personalHatimNextPage, personalHatimProgress, setPersonalHatimRead,
} from '@/services/personalHatim';

const find = async (id: string) => (await getPersonalHatims()).find(h => h.id === id)!;

describe('personal hatim', () => {
    it('moves on only with the next unread page', async () => {
        const hatim = await createPersonalHatim('Test', undefined, new Date(2026, 11, 9));
        await markPersonalHatimPage(hatim.id, 1);
        await markPersonalHatimPage(hatim.id, 2);
        await markPersonalHatimPage(hatim.id, 10); // jumped ahead
        await markPersonalHatimPage(hatim.id, 1); // leafed back
        expect((await find(hatim.id)).read).toBe(2);
        expect(personalHatimNextPage(await find(hatim.id))).toBe(3);
    });

    it('clamps the pages read and paces against the deadline', async () => {
        const start = new Date(2026, 11, 9);
        const hatim = await createPersonalHatim('Plan', new Date(2027, 2, 4), start);
        await setPersonalHatimRead(hatim.id, 900);
        expect((await find(hatim.id)).read).toBe(604);
        await setPersonalHatimRead(hatim.id, 0);
        const progress = personalHatimProgress(await find(hatim.id), start)!;
        expect(progress.pagesPerDay).toBe(Math.ceil(604 / 86));
    });
});

describe('personal hatim sync data', () => {
    it('remembers deleted hatims and merges the account copy without bringing them back', async () => {
        const kept = await createPersonalHatim('Kept', undefined, new Date(2026, 11, 10));
        const gone = await createPersonalHatim('Gone', undefined, new Date(2026, 11, 11));
        await deletePersonalHatim(gone.id);
        await mergeRemotePersonalHatims({ hatims: [{ ...gone, read: 5 }, { ...kept, read: 7, readAt: Date.now() + 1 }], deleted: {} });
        const { hatims, deleted } = await getPersonalHatimsState();
        expect(hatims.some(h => h.id === gone.id)).toBe(false);
        expect(deleted[gone.id]).toBeGreaterThan(0);
        expect(hatims.find(h => h.id === kept.id)!.read).toBe(7);
    });

    it('stamps reads and corrections, and tells the sync whether to send now', async () => {
        const writes: boolean[] = [];
        onPersonalHatimsWrite(urgent => writes.push(urgent));
        const hatim = await createPersonalHatim('Stamps', undefined, new Date(2026, 11, 12));
        await markPersonalHatimPage(hatim.id, 1);
        await setPersonalHatimRead(hatim.id, 0);
        onPersonalHatimsWrite(null);
        expect(writes).toEqual([true, false, true]);
        const stored = await find(hatim.id);
        expect(stored.readAt).toBeGreaterThan(0);
        expect(stored.correctedAt).toBe(stored.readAt);
    });
});
