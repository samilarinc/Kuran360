import fs from 'fs';
import path from 'path';
import { createInstance, TFunction } from 'i18next';
import en from '@/locales/en.json';
import tr from '@/locales/tr.json';
import { getDocumentTitle } from '@/navigation/documentTitle';

jest.mock('@/data/quranData', () => ({ getSurahsList: () => [{ number: 2, name: 'Bakara' }, { number: 112, name: 'İhlas' }] }));

/** Every screen the navigator knows, read from its route type */
const SCREENS = fs.readFileSync(path.join(__dirname, '../../src/navigation/AppNavigator.tsx'), 'utf8')
    .match(/^\s*screen: ('.+);$/m)![1].split('|').map(screen => screen.trim().replace(/'/g, ''));
/** Named after what they show rather than by a fixed key */
const BY_PARAMS = ['Main', 'SurahDetail', 'RootVerses', 'ToolMenu'];

describe.each([['tr', tr], ['en', en]])('web tab title in %s', (lng, translation) => {
    let t: TFunction;
    const missing: string[] = [];
    beforeAll(async () => {
        const i18n = createInstance();
        t = await i18n.init({ lng, resources: { [lng]: { translation } }, saveMissing: true, missingKeyHandler: (_l, _ns, key) => { missing.push(key); } });
    });
    beforeEach(() => { missing.length = 0; });

    it('names every screen with a text of this language', () => {
        expect(SCREENS.length).toBeGreaterThan(50);
        for (const screen of SCREENS.filter(name => !BY_PARAMS.includes(name))) {
            expect([screen, getDocumentTitle({ screen }, t)]).toEqual([screen, expect.stringMatching(/^.+ \| Kuran360$/)]);
        }
        expect(missing).toEqual([]);
    });

    it('is just the app name on the main menu and where there is nothing to name', () => {
        for (const screen of ['Main', 'SurahDetail', 'RootVerses', 'ToolMenu']) {
            expect(getDocumentTitle({ screen }, t)).toBe('Kuran360');
        }
    });

    it('names the surah, the root and the submenu', () => {
        const surah = (translation.surahNames as Record<string, string>)['112'];
        expect(getDocumentTitle({ screen: 'SurahDetail', params: { surah: { number: 112 } } }, t)).toBe(`${surah} | Kuran360`);
        expect(getDocumentTitle({ screen: 'RootVerses', params: { root: 'abc' } }, t)).toBe('abc | Kuran360');
        const [menu, name] = Object.entries(translation.mainScreen.submenus)[0];
        expect(getDocumentTitle({ screen: 'ToolMenu', params: { menu } }, t)).toBe(`${name} | Kuran360`);
    });

    it('names the kandil night', () => {
        const [kandilId, name] = Object.entries(translation.specialDays.names)[0];
        expect(getDocumentTitle({ screen: 'Kandil', params: { kandilId } }, t)).toBe(`${name} | Kuran360`);
    });

    it('names the dua by who made it and its verses, and a list of duas by its person or topic', () => {
        const { people, topics } = translation.quranDuas;
        const surah = (translation.surahNames as Record<string, string>)['2'];
        expect(getDocumentTitle({ screen: 'QuranDua', params: { duaId: '2_285' } }, t)).toBe(`${people.believers}, ${surah} 285-286 | Kuran360`);
        expect(getDocumentTitle({ screen: 'QuranDuas', params: { duaGroup: 'family' } }, t)).toBe(`${topics.family} | Kuran360`);
    });
});
