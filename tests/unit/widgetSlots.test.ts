import type { TFunction } from 'i18next';
import { dhikrCounterDesign, findDesignMistakes, syncWidgetSlots } from '@/services/widgetSlots';
import { PrayerNotification, SlotDesign } from '../../modules/prayer-notification';

const mockVariant = { IS_DEV_APP: false };
jest.mock('@/constants/appVariant', () => ({ get IS_DEV_APP() { return mockVariant.IS_DEV_APP; } }));
jest.mock('@/constants/nativeFeatures', () => ({ HAS_SLOTS_NATIVE: true }));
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
        expect(JSON.parse(setSlots.mock.calls[0][0]).designs.map((design: SlotDesign) => design.id)).toEqual(['dhikr']);
    });

    it('finds nothing wrong with the example', () => {
        expect(findDesignMistakes(dhikrCounterDesign(t), {})).toEqual([]);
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
});
