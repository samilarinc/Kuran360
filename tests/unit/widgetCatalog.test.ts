import { chosenDesign, designName, parseCatalog, WidgetCatalog } from '@/services/widgetCatalog';

jest.mock('@/constants/nativeFeatures', () => ({ HAS_LEAF_NATIVE: true }));
jest.mock('@/services/viewAsMode', () => ({ isViewAsActive: () => false }));
jest.mock('../../modules/prayer-notification', () => ({ PrayerNotification: null }));

const catalog: WidgetCatalog = {
    styles: [{ id: 'k', name: { tr: 'Klasik', en: 'Classic' } }, { id: 'y', name: { tr: 'Yaldız' } }],
    cards: [],
};

describe('widget catalog', () => {
    it('reads a catalog and drops designs it cannot use', () => {
        expect(parseCatalog(JSON.stringify(catalog))).toEqual(catalog);
        const odd = { ...catalog, cards: [{ id: '../x', name: { tr: 'X' } }, { id: 'ayet' }, { id: 'ayet', name: { tr: 'Ayet' } }] };
        expect(parseCatalog(JSON.stringify(odd))?.cards).toEqual([{ id: 'ayet', name: { tr: 'Ayet' } }]);
    });

    it('takes the home page, nothing or an empty list for no catalog', () => {
        for (const text of ['<!DOCTYPE html>', '', null, '{}', 'null', '{"styles":[],"cards":[]}']) expect(parseCatalog(text)).toBeNull();
    });

    it('falls back to the first design and to the Turkish name', () => {
        expect(chosenDesign(catalog.styles, 'y')?.id).toBe('y');
        expect(chosenDesign(catalog.styles, 'gone')?.id).toBe('k');
        expect(chosenDesign([], 'k')).toBeUndefined();
        expect(designName(catalog.styles[0], 'en-US')).toBe('Classic');
        expect(designName(catalog.styles[1], 'en')).toBe('Yaldız');
    });
});
