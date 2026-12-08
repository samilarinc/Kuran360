jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn() }));
jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('../../modules/quran-speech', () => ({ QuranSpeech: null }));

import { AVAILABLE_TOOLS } from '@/data/menuTools';
import { AUTO_SHORTCUTS, MAX_SHORTCUTS, autoShortcuts, cleanPinned, movePinned, togglePinned } from '@/services/menuShortcuts';

describe('menu shortcuts', () => {
    it('picks the most opened tools, at least twice, ties in menu order', () => {
        const auto = autoShortcuts({ duas: 5, zikirmatik: 5, hatim: 1, tafsir: 9, qibla: 2, kaza: 3, talks: 4 }, AVAILABLE_TOOLS);
        expect(auto).toHaveLength(AUTO_SHORTCUTS);
        expect(auto).toEqual(['tafsir', 'duas', 'zikirmatik', 'talks']);
        expect(autoShortcuts({ hatim: 1 }, AVAILABLE_TOOLS)).toEqual([]);
    });

    it('drops unknown and repeated pins', () => {
        expect(cleanPinned(['duas', 'nope', 'duas', 'kaza'])).toEqual(['duas', 'kaza']);
    });

    it('toggles a pin and stops at the limit', () => {
        expect(togglePinned(['duas'], 'duas')).toEqual([]);
        expect(togglePinned([], 'duas')).toEqual(['duas']);
        const full = AVAILABLE_TOOLS.slice(0, MAX_SHORTCUTS);
        expect(togglePinned(full, AVAILABLE_TOOLS[MAX_SHORTCUTS])).toEqual(full);
    });

    it('moves a pin within the list', () => {
        expect(movePinned(['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b']);
        expect(movePinned(['a', 'b'], 'a', -1)).toEqual(['a', 'b']);
    });
});
