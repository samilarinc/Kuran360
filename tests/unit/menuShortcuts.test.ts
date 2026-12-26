jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn() }));
jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('../../modules/quran-speech', () => ({ QuranSpeech: null }));

import { AVAILABLE_TOOLS, RESUME_TOOL_ID, SUBMENUS, TOOL_GROUPS, parsePassageToolId, parseVerseToolId, passageToolId, verseToolId } from '@/data/menuTools';
import { AUTO_SHORTCUTS, MAX_SHORTCUTS, autoShortcuts, cleanPinned, movePinned, togglePinned } from '@/services/menuShortcuts';

describe('menu shortcuts', () => {
    it('picks the most opened tools, at least twice, ties in menu order', () => {
        const auto = autoShortcuts({ duas: 5, zikirmatik: 5, hatim: 1, tafsir: 9, qibla: 2, kaza: 3, talks: 4 }, AVAILABLE_TOOLS);
        expect(auto).toHaveLength(AUTO_SHORTCUTS);
        expect(auto).toEqual(['tafsir', 'duas', 'zikirmatik', 'talks']);
        expect(autoShortcuts({ hatim: 1 }, AVAILABLE_TOOLS)).toEqual([]);
    });

    it('lists every tool in exactly one group of the sheet', () => {
        expect(TOOL_GROUPS.flatMap(group => group.tools).sort()).toEqual([...AVAILABLE_TOOLS].sort());
    });

    it('puts known tools in the submenus, each in one', () => {
        const tools = Object.values(SUBMENUS).flatMap(menu => menu.tools);
        expect(new Set(tools).size).toBe(tools.length);
        expect(AVAILABLE_TOOLS).toEqual(expect.arrayContaining(tools));
    });

    it('drops unknown and repeated pins', () => {
        expect(cleanPinned(['duas', 'nope', 'duas', 'kaza'])).toEqual(['duas', 'kaza']);
    });

    it('takes any My Verses passage as a pin', () => {
        const id = passageToolId({ surah: 2, from: 285, to: 286 });
        expect(parsePassageToolId(id)).toEqual({ surah: 2, from: 285, to: 286 });
        expect(cleanPinned([id, 'verses-0-1-1', 'verses-115-1-1', 'verses-2-9-3', 'verses-2-9'])).toEqual([id]);
        expect(togglePinned([id], id)).toEqual([]);
    });

    it('takes a last-read place and the way back to the newest one as pins', () => {
        const id = verseToolId(2, 255);
        expect(parseVerseToolId(id)).toEqual({ surah: 2, verse: 255 });
        expect(cleanPinned([RESUME_TOOL_ID, id, 'verse-0-1', 'verse-115-1', 'verse-2'])).toEqual([RESUME_TOOL_ID, id]);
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

describe('dua tools', () => {
    it('lists the duas screen and each dua, opening it with its id', () => {
        const { MENU_TOOLS, duaToolId } = require('@/data/menuTools');
        const { DUAS } = require('@/data/duas');
        expect(AVAILABLE_TOOLS).toEqual(expect.arrayContaining(['quran-duas', 'dua-list']));
        for (const dua of DUAS) {
            expect(MENU_TOOLS[duaToolId(dua.id)]).toMatchObject({ screen: 'Duas', params: { duaId: dua.id } });
        }
    });
});
