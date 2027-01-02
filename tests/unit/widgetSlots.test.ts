import type { TFunction } from 'i18next';
import { dhikrCounterDesign, findDesignMistakes, syncWidgetSlots } from '@/services/widgetSlots';
import { loadSlotShowcase } from '@/services/widgetSlotShowcase';
import { PrayerNotification, SlotDesign } from '../../modules/prayer-notification';

const mockVariant = { IS_DEV_APP: false };
jest.mock('@/constants/appVariant', () => ({ get IS_DEV_APP() { return mockVariant.IS_DEV_APP; } }));
jest.mock('@/constants/nativeFeatures', () => ({ HAS_SLOTS_NATIVE: true }));
jest.mock('react-native', () => ({ Linking: {} }));
jest.mock('expo-file-system/legacy', () => ({ documentDirectory: 'file:///app/', writeAsStringAsync: jest.fn(async () => { }), EncodingType: { Base64: 'base64' } }));
jest.mock('@/services/viewAsMode', () => ({ isViewAsActive: () => false }));
jest.mock('../../modules/prayer-notification', () => ({ PrayerNotification: { getSlotEngine: () => 1, setSlots: jest.fn(async () => []) } }));

const t = ((key: string) => key) as unknown as TFunction;
const setSlots = PrayerNotification!.setSlots as jest.Mock;

describe('widget slots', () => {
    beforeEach(() => setSlots.mockClear());

    it('sends designs to the dev app and testers only', async () => {
        mockVariant.IS_DEV_APP = false;
        await syncWidgetSlots(false, t);
        expect(setSlots).not.toHaveBeenCalled();
        await syncWidgetSlots(true, t);
        mockVariant.IS_DEV_APP = true;
        await syncWidgetSlots(false, t);
        expect(setSlots).toHaveBeenCalledTimes(2);
        const sent = setSlots.mock.calls.map(([json]) => JSON.parse(json).designs.map((design: SlotDesign) => design.id));
        expect(sent).toEqual([['dhikr'], ['showcase', 'dhikr']]);
    });

    it('finds nothing wrong with the example', () => {
        expect(findDesignMistakes(dhikrCounterDesign(t), {})).toEqual([]);
    });

    it('shows every kind of node in the four sizes of the showcase', async () => {
        const { design, data } = await loadSlotShowcase(t);
        expect(findDesignMistakes(design, data)).toEqual([]);
        expect(Object.keys(design.views)).toEqual(['small', 'wide', 'tall', 'large']);
        const json = JSON.stringify(design.views.large);
        for (const type of ['row', 'column', 'box', 'text', 'image', 'line', 'progress', 'ring', 'icon', 'countdown', 'countup', 'clock']) {
            expect(json).toContain(`"type":"${type}"`);
        }
    });

    it('finds names nobody fills in and variables that do not exist', () => {
        const design: SlotDesign = {
            id: 'my design',
            variables: { half: 0.5 },
            views: {
                wide: {
                    root: {
                        type: 'row', tap: { add: 'count' },
                        children: [
                            { type: 'text', text: '{next} {time5} {menu} {soup}' },
                            { type: 'box', when: ['{nope}', 1], tap: { open: 'surah/{surah}' } },
                        ],
                    },
                },
            },
        };
        expect(findDesignMistakes(design, { values: { menu: 'x' }, timeline: [{ at: 1, values: { soup: 'y' } }] })).toEqual([
            'Bad id', 'Bad variable half', 'Unknown variable count', 'Unknown value nope', 'Unknown value surah',
        ]);
        expect(findDesignMistakes({ id: 'a', views: {} }, {})).toEqual(['No view']);
    });

    it('looks into breakpoints, conditions and paths', () => {
        const design: SlotDesign = {
            id: 'a',
            path: 'a b',
            variables: { count: { first: 0, daily: true }, half: { first: 0.5, daily: true } },
            views: {
                small: {
                    root: { type: 'box', when: [['{count}', '>', 3], ['{gone}', '<', 5]], tap: [{ add: 'count' }, { open: 'search?q=%C5%9F&w={widget}' }] },
                    sizes: [{ minWidth: 300, root: { type: 'text', text: '{soup} {width}', tap: [{ open: 'a' }, { open: 'b%2' }] } }],
                },
            },
        };
        expect(findDesignMistakes(design, {})).toEqual([
            'Bad variable half', 'Bad path a b', 'Unknown value gone', 'Unknown value soup', 'Two pages in one tap', 'Bad path b%2',
        ]);
    });
});
