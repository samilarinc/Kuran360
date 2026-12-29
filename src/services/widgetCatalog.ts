import AsyncStorage from '@react-native-async-storage/async-storage';
import { HAS_LEAF_NATIVE } from '@/constants/nativeFeatures';
import { isViewAsActive } from '@/services/viewAsMode';
import { LeafWidgetSettings, PrayerNotification } from '../../modules/prayer-notification';

/**
 * The home screen widgets whose pictures are drawn on the server (server/calendar-leaf): the calendar leaf and the
 * daily card. The server's catalog lists the leaf's styles and the cards, so new ones reach the app without an update.
 */

const LEAF_URL = 'https://kuran360.com/leaf';
const CATALOG_KEY = 'widgetCatalog';
const TIMEOUT_MS = 10_000;

export interface WidgetDesign {
    id: string;
    /** By language; Turkish is always there */
    name: Record<string, string>;
}

export interface WidgetCatalog {
    styles: WidgetDesign[];
    cards: WidgetDesign[];
}

/** The calendar leaf widget came with a later app build than the other widgets. */
export const isLeafWidgetSupported = () => HAS_LEAF_NATIVE;

const isDesign = (item: any): item is WidgetDesign =>
    typeof item?.id === 'string' && /^[a-z0-9]+$/.test(item.id) && typeof item.name?.tr === 'string';

/** Null for anything but a catalog: the site answers a missing file with its home page. */
export const parseCatalog = (text: string | null): WidgetCatalog | null => {
    try {
        const { styles, cards } = JSON.parse(text ?? '');
        if (!Array.isArray(styles) || !Array.isArray(cards)) return null;
        const catalog = { styles: styles.filter(isDesign), cards: cards.filter(isDesign) };
        return catalog.styles.length > 0 ? catalog : null;
    } catch {
        return null;
    }
};

export const designName = (design: WidgetDesign, language: string): string =>
    design.name[language.split('-')[0]] ?? design.name.tr;

/** The chosen design; the first one when it isn't in the catalog (any more), as the widget does. */
export const chosenDesign = (designs: WidgetDesign[], id: string): WidgetDesign | undefined =>
    designs.find(design => design.id === id) ?? designs[0];

let fetched: Promise<WidgetCatalog> | null = null;

/** The server's catalog, fetched once per app start; the last known one without internet, null when there is none. */
export const loadWidgetCatalog = async (): Promise<WidgetCatalog | null> => {
    fetched ??= (async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
        try {
            const text = await (await fetch(`${LEAF_URL}/catalog.json`, { signal: controller.signal })).text();
            const catalog = parseCatalog(text);
            if (!catalog) throw new Error('No widget catalog');
            await AsyncStorage.setItem(CATALOG_KEY, text).catch(() => { });
            return catalog;
        } finally {
            clearTimeout(timer);
        }
    })();
    try {
        return await fetched;
    } catch {
        fetched = null;
        return parseCatalog(await AsyncStorage.getItem(CATALOG_KEY).catch(() => null));
    }
};

export const syncLeafWidget = async (settings: Pick<LeafWidgetSettings, 'style' | 'card' | 'tearByHand'>): Promise<void> => {
    if (!isLeafWidgetSupported() || isViewAsActive()) return;
    const catalog = await loadWidgetCatalog();
    const data: LeafWidgetSettings = { ...settings, hasCards: !!catalog?.cards.length, url: LEAF_URL };
    await PrayerNotification?.setLeafSettings?.(JSON.stringify(data));
};
