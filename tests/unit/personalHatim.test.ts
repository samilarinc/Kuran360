jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(() => Promise.resolve(null)), setItem: jest.fn(() => Promise.resolve()) }));
jest.mock('@/services/kazaTracker', () => ({ loadKaza: jest.fn(), saveKazaCounts: jest.fn() }));

import {
    createPersonalHatim, getPersonalHatims, markPersonalHatimPage, personalHatimNextPage, personalHatimProgress, setPersonalHatimRead,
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
