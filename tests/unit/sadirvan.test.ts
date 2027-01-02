import { ADMIN_UID } from '@/constants/admin';
import type { SadirvanRating } from '@/utils/sadirvanStats';

const mockAuth: { currentUser: { uid: string } | null } = { currentUser: null };

jest.mock('expo-location', () => ({}));
jest.mock('@/services/firebase', () => ({ db: {}, auth: mockAuth }));
jest.mock('@/services/firestore', () => require('./stubs/memoryFirestore'));

const load = () => ({
    ...require('@/services/sadirvan') as typeof import('@/services/sadirvan'),
    fs: require('./stubs/memoryFirestore') as typeof import('./stubs/memoryFirestore'),
});

const HERE = { lat: 41, lng: 29 };
const rating = (stars: number): SadirvanRating => ({
    cleanliness: stars, comfort: stars, hotWater: true, women: null, indoor: null, towel: null, womenCleanliness: null, womenComfort: null,
});
const start = new Date(2026, 11, 1, 12).getTime();
const minutes = (n: number) => jest.setSystemTime(start + n * 60_000);

/** A şadırvan added by 'maker' */
const added = async (app = load()) => {
    const id = await app.addSadirvan('maker', '  Fountain  ', HERE, null);
    return { ...app, id, stored: () => app.fs.read(`sadirvans/${id}`) };
};

beforeEach(() => {
    jest.useFakeTimers({ now: start, doNotFake: ['setImmediate', 'queueMicrotask', 'nextTick'] });
    jest.resetModules();
    jest.restoreAllMocks();
    mockAuth.currentUser = null;
});
afterEach(() => jest.useRealTimers());

describe('adding a şadırvan', () => {
    it('stores it without saying who added it', async () => {
        const { id, stored, fs, fetchSadirvan, isSadirvanCreator } = await added();
        expect(stored()).toMatchObject({ name: 'Fountain', lat: 41, lng: 29, stats: { count: 0 } });
        expect(JSON.stringify(stored())).not.toContain('maker');
        expect(stored().authorKey).toBe(fs.read('authorKeys/maker').sadirvan);
        expect(await fetchSadirvan(id)).toMatchObject({ id, createdAt: start });
        expect(await isSadirvanCreator(id, 'maker')).toBe(true);
        expect(await isSadirvanCreator(id, 'other')).toBe(false);
        fs.control.fail = () => new Error('permission-denied');
        expect(await isSadirvanCreator(id, 'maker')).toBe(false);
    });

    it('waits a minute between two, and stops at ten a day', async () => {
        const { addSadirvan } = await added();
        await expect(addSadirvan('maker', 'Two', HERE, null)).rejects.toThrow('too-soon');
        for (let i = 1; i < 10; i++) {
            minutes(i * 2);
            await addSadirvan('maker', 'More', HERE, null);
        }
        minutes(30);
        await expect(addSadirvan('maker', 'Eleventh', HERE, null)).rejects.toThrow('limit');
        minutes(25 * 60);
        await expect(addSadirvan('maker', 'Next day', HERE, null)).resolves.toEqual(expect.any(String));
    });

    it('writes nothing when it cannot all be written', async () => {
        const app = load();
        app.fs.control.fail = (op, path) => (op === 'set' && path.endsWith('/private/owner') ? new Error('refused') : undefined);
        await expect(app.addSadirvan('maker', 'N', HERE, null)).rejects.toThrow('refused');
        expect([...app.fs.docs.keys()].filter(path => !path.startsWith('authorKeys'))).toEqual([]);
    });
});

describe('rating', () => {
    it('counts each person once, their latest rating', async () => {
        const { id, stored, rateSadirvan, fetchMyRating } = await added();
        await rateSadirvan(id, 'a', rating(5));
        await rateSadirvan(id, 'b', rating(3));
        await rateSadirvan(id, 'a', rating(1));
        expect(stored().stats).toMatchObject({ count: 2, cleanlinessSum: 4, comfortSum: 4, hotWaterYes: 2 });
        expect(await fetchMyRating(id, 'a')).toEqual(rating(1));
        expect(await fetchMyRating(id, 'c')).toBeNull();
    });

    it('fails for one that is gone, and offline', async () => {
        const { id, stored, rateSadirvan, fs } = await added();
        await expect(rateSadirvan('nothing', 'a', rating(5))).rejects.toThrow('not-found');
        fs.control.offline = true;
        await expect(rateSadirvan(id, 'a', rating(5))).rejects.toThrow('offline');
        expect(stored().stats.count).toBe(0);
    });
});

describe('finding şadırvans', () => {
    const put = (app: ReturnType<typeof load>, id: string, lat: number) => {
        const { geohashForLocation } = require('geofire-common');
        app.fs.seed(`sadirvans/${id}`, { name: id, lat, lng: 29, geohash: geohashForLocation([lat, 29]) });
    };

    it('lists the ones within reach, nearest first', async () => {
        const app = load();
        put(app, 'farther', 41.05);
        put(app, 'near', 41.001);
        put(app, 'away', 41.5);
        const found = await app.fetchNearby(HERE);
        expect(found.map(s => s.id)).toEqual(['near', 'farther']);
        expect(found[0].distanceM).toBeCloseTo(111, -1);
        expect((await app.fetchNearby(HERE, 500)).map(s => s.id)).toEqual(['near']);
    });

    it('goes past the first page', async () => {
        const app = load();
        for (let i = 0; i < 301; i++) put(app, `s${i}`, 41 + i / 1_000_000);
        expect(await app.fetchNearby(HERE)).toHaveLength(301);
        const all = await app.fetchAllSadirvans(null);
        expect(all).toHaveLength(301);
        expect(all[0].distanceM).toBeNull();
    });

    it('never misses the ones around the user, however many there are', async () => {
        const app = load();
        // More than every page together, all of them before the near one in geohash order
        for (let i = 0; i < 1500; i++) put(app, `south${i}`, -40 + i / 100_000);
        put(app, 'near', 41.001);
        const all = await app.fetchAllSadirvans(HERE);
        expect(all.map(s => s.id)).toContain('near');
        expect(new Set(all.map(s => s.id)).size).toBe(all.length);
    });
});

describe('renaming and removing', () => {
    it('renames within the allowed length', async () => {
        const { id, stored, renameSadirvan, MAX_NAME_LENGTH } = await added();
        await renameSadirvan(id, ` ${'X'.repeat(200)} `);
        expect(stored().name).toBe('X'.repeat(MAX_NAME_LENGTH));
    });

    it('its maker removes it and its owner note; others\' ratings are for the admin', async () => {
        const { id, deleteSadirvan, rateSadirvan, fs } = await added();
        await rateSadirvan(id, 'a', rating(5));
        mockAuth.currentUser = { uid: 'maker' };
        await deleteSadirvan(id);
        expect(fs.docs.has(`sadirvans/${id}`)).toBe(false);
        expect(fs.docs.has(`sadirvans/${id}/private/owner`)).toBe(false);
        expect(fs.docs.has(`sadirvans/${id}/ratings/a`)).toBe(true);
    });

    it('the admin removes the ratings with it', async () => {
        const { id, deleteSadirvan, fs } = await added();
        for (let i = 0; i < 401; i++) fs.seed(`sadirvans/${id}/ratings/r${i}`, {});
        mockAuth.currentUser = { uid: ADMIN_UID };
        await deleteSadirvan(id);
        expect([...fs.docs.keys()].filter(path => path.startsWith('sadirvans/'))).toEqual([]);
    });
});

describe('deleting the account', () => {
    it('takes back the ratings and the name on added ones, leaving others\' alone', async () => {
        const app = await added();
        const { id, stored, rateSadirvan, leaveSadirvans, fs } = app;
        minutes(2);
        const theirs = await app.addSadirvan('other', 'Theirs', HERE, null);
        await rateSadirvan(id, 'maker', rating(5));
        await rateSadirvan(id, 'other', rating(2));
        await leaveSadirvans('maker');
        expect(stored()).toMatchObject({ authorKey: '', stats: { count: 1, cleanlinessSum: 2 } });
        expect(fs.docs.has(`sadirvans/${id}/ratings/maker`)).toBe(false);
        expect(fs.docs.has(`sadirvans/${id}/private/owner`)).toBe(false);
        expect(fs.read(`sadirvans/${theirs}`).authorKey).not.toBe('');
    });

    it('goes on past a rating it cannot take back, and works for one who added nothing', async () => {
        const logged = jest.spyOn(console, 'error').mockImplementation(() => { });
        const { id, stored, rateSadirvan, leaveSadirvans, fs } = await added();
        await rateSadirvan(id, 'a', rating(5));
        fs.control.fail = op => (op === 'update' ? new Error('refused') : undefined);
        await expect(leaveSadirvans('a')).resolves.toBeUndefined();
        expect(logged).toHaveBeenCalled();
        // Neither half of the change happened
        expect(stored().stats.count).toBe(1);
        expect(fs.docs.has(`sadirvans/${id}/ratings/a`)).toBe(true);
    });
});
