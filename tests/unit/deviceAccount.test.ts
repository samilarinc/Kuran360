const mockStore = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: jest.fn(async (key: string) => mockStore.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => { mockStore.set(key, value); }),
    removeItem: jest.fn(async (key: string) => { mockStore.delete(key); }),
    multiRemove: jest.fn(async (keys: string[]) => { keys.forEach(key => mockStore.delete(key)); }),
}));
jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));
jest.mock('@/services/firebase', () => ({ db: {} }));
jest.mock('@/services/firestore', () => ({
    clearIndexedDbPersistence: jest.fn(async () => { }),
    waitForPendingWrites: jest.fn(async () => { }),
}));

import { applyPendingWipe, claimDevice, flushBeforeSignOut, noteSignOutWipe, onSignOutFlush, releaseSettings } from '@/services/deviceAccount';
import { clearIndexedDbPersistence } from '@/services/firestore';

const fill = () => {
    mockStore.set('quran_app_bookmarks', '[1]');
    mockStore.set('talks.v1', '{}');
    mockStore.set('quran_app_settings', '{}');
    mockStore.set('quran_app_prayer_location', '{}');
    mockStore.set('kaza.tracker.v1', JSON.stringify({ owed: { sabah: 3 }, madeUp: {}, imported: ['2026-12-01:0'] }));
    mockStore.set('hijri-cal-notes', 'device only');
};

beforeEach(() => mockStore.clear());

describe('deviceAccount', () => {
    it('gives data made while signed out to the first account', async () => {
        fill();
        expect(await claimDevice('a')).toBe(true);
        expect(mockStore.get('quran_app_bookmarks')).toBe('[1]');
        expect(await claimDevice('a')).toBe(true);
    });

    it('removes the records at the start after signing out, and keeps the settings', async () => {
        fill();
        await claimDevice('a');
        await noteSignOutWipe('a');
        expect(mockStore.has('quran_app_bookmarks')).toBe(true);
        await applyPendingWipe();
        expect(mockStore.has('quran_app_bookmarks')).toBe(false);
        expect(mockStore.has('talks.v1')).toBe(false);
        expect(JSON.parse(mockStore.get('kaza.tracker.v1')!)).toEqual({ owed: {}, madeUp: {}, imported: ['2026-12-01:0'] });
        expect(mockStore.has('quran_app_settings')).toBe(true);
        expect(mockStore.get('hijri-cal-notes')).toBe('device only');
        expect(clearIndexedDbPersistence).toHaveBeenCalled();
        // Nothing left to do at the next start
        mockStore.set('quran_app_bookmarks', '[2]');
        await applyPendingWipe();
        expect(mockStore.get('quran_app_bookmarks')).toBe('[2]');
    });

    it('does not hand the last account\'s settings to the next one, unless they were changed signed out', async () => {
        fill();
        await claimDevice('a');
        await noteSignOutWipe('a');
        await applyPendingWipe();
        const signedOut = new Map(mockStore);
        expect(await claimDevice('b')).toBe(true);
        expect(mockStore.has('quran_app_prayer_location')).toBe(false);

        mockStore.clear();
        signedOut.forEach((value, key) => mockStore.set(key, value));
        await releaseSettings();
        expect(await claimDevice('b')).toBe(true);
        expect(mockStore.has('quran_app_prayer_location')).toBe(true);
    });

    it('removes everything when another account signs in over data that was left', async () => {
        fill();
        await claimDevice('a');
        expect(await claimDevice('b')).toBe(false);
        await applyPendingWipe();
        expect(mockStore.has('quran_app_bookmarks')).toBe(false);
        expect(mockStore.has('quran_app_settings')).toBe(false);
        expect(await claimDevice('b')).toBe(true);
    });

    it('reports whether every sync got through', async () => {
        const stop = onSignOutFlush(async () => true);
        expect(await flushBeforeSignOut()).toBe(true);
        const stopFailing = onSignOutFlush(async () => false);
        expect(await flushBeforeSignOut()).toBe(false);
        stopFailing();
        const stopThrowing = onSignOutFlush(async () => { throw new Error('offline'); });
        expect(await flushBeforeSignOut()).toBe(false);
        stopThrowing();
        stop();
    });
});
