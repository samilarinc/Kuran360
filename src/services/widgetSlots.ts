import type { TFunction } from 'i18next';
import { IS_DEV_APP } from '@/constants/appVariant';
import { HAS_SLOTS_NATIVE } from '@/constants/nativeFeatures';
import { DARK_COLORS, LIGHT_COLORS } from '@/theme';
import { isViewAsActive } from '@/services/viewAsMode';
import { PrayerNotification, SlotData, SlotDesign, SlotNode, SlotTap } from '../../modules/prayer-notification';

/**
 * The widget slots (Android): blank widgets in the app that draw the designs sent from here, so a new design reaches
 * phones with an update over the air. Only the dev app and testers get them until the first designs are approved.
 */

const NAME = /^[A-Za-z0-9_]+$/;
const BINDING = /\{([A-Za-z0-9_]+)\}/g;
/** What slotValues in PrayerWidgets.kt fills in */
const BUILT_IN = new Set([
    'date', 'day', 'month', 'year', 'weekday', 'location', 'hijri', 'next', 'nextIndex', 'nextAt', 'until', 'current', 'currentIndex', 'kerahat',
    ...Array.from({ length: 6 }, (_, i) => [`label${i}`, `time${i}`]).flat(),
    'verseArabic', 'verseMeal', 'verseRef', 'versePath',
]);

const childrenOf = (node: SlotNode): SlotNode[] => ('children' in node && node.children) || [];
const tapsOf = (tap: SlotTap | undefined) => (tap === undefined ? [] : Array.isArray(tap) ? tap : [tap]);

/** Mistakes the widget would hide: names nobody fills in and variables that don't exist. It leaves out what it can't read itself. */
export const findDesignMistakes = (design: SlotDesign, data: SlotData): string[] => {
    const mistakes: string[] = [];
    const variables = new Set(Object.keys(design.variables ?? {}));
    const values = new Set([...Object.keys(data.values ?? {}), ...(data.timeline ?? []).flatMap(entry => Object.keys(entry.values))]);
    const checkText = (text: unknown) => {
        for (const [, name] of String(text ?? '').matchAll(BINDING)) {
            if (!variables.has(name) && !values.has(name) && !BUILT_IN.has(name)) mistakes.push(`Unknown value ${name}`);
        }
    };
    const check = (node: SlotNode) => {
        Object.entries(node).filter(([key]) => key !== 'children' && key !== 'tap').forEach(([, value]) => [value].flat().forEach(checkText));
        for (const action of tapsOf(node.tap)) {
            if ('open' in action) {
                checkText(action.open);
                continue;
            }
            const name = 'add' in action ? action.add : action.reset;
            if (!variables.has(name)) mistakes.push(`Unknown variable ${name}`);
        }
        childrenOf(node).forEach(check);
    };
    if (!NAME.test(design.id)) mistakes.push('Bad id');
    if (Object.keys(design.views).length === 0) mistakes.push('No view');
    for (const name of variables) if (!NAME.test(name) || !Number.isInteger(design.variables?.[name])) mistakes.push(`Bad variable ${name}`);
    checkText(design.description);
    checkText(design.path);
    Object.values(design.views).forEach(view => check(view.root));
    return mistakes;
};

const RESET_ICON = 'M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z';
const ROUND = 33;

/** A plain example that tries the engine out: a tap anywhere counts, in rounds of 33 */
export const dhikrCounterDesign = (t: TFunction): SlotDesign => ({
    id: 'dhikr',
    variables: { count: 0, total: 0 },
    description: `${t('zikirmatik.title')}, {total}`,
    path: 'zikirmatik',
    colors: {
        paper: [LIGHT_COLORS.background, DARK_COLORS.background],
        ink: [LIGHT_COLORS.text, DARK_COLORS.text],
        gilding: [LIGHT_COLORS.accent, DARK_COLORS.accent],
        track: ['#33966B22', '#33D2A857'],
    },
    views: {
        small: {
            base: [160, 160],
            root: {
                type: 'column', fill: 'paper', radius: 20, pad: 12, gap: 8, alignX: 'center',
                tap: [{ add: 'count', modulo: ROUND }, { add: 'total' }],
                description: t('zikirmatik.title'),
                children: [
                    {
                        type: 'ring', weight: 1, value: '{count}', max: ROUND, color: 'gilding', track: 'track', thickness: 7, alignX: 'center', alignY: 'center',
                        children: [{ type: 'text', text: '{count}', font: 'medium', size: 40, minSize: 16, color: 'ink' }],
                    },
                    {
                        type: 'row', width: 'fill', alignX: 'between', alignY: 'center',
                        children: [
                            { type: 'text', text: '{total}', size: 15, color: 'ink' },
                            {
                                type: 'box', width: 32, height: 32, pad: 6, tap: [{ reset: 'count' }, { reset: 'total' }], description: t('zikirmatik.reset'),
                                children: [{ type: 'icon', path: RESET_ICON, width: 'fill', height: 'fill', color: 'gilding' }],
                            },
                        ],
                    },
                ],
            },
        },
    },
});

/** Sends the designs to the widgets, which also puts the blank widgets in the launcher's list the first time. */
export const syncWidgetSlots = async (isTester: boolean, t: TFunction): Promise<void> => {
    if (!HAS_SLOTS_NATIVE || isViewAsActive() || !(IS_DEV_APP || isTester)) return;
    const data: SlotData = {};
    const engine = PrayerNotification?.getSlotEngine?.() ?? 1;
    const designs = [dhikrCounterDesign(t)].filter(design => {
        if ((design.engine ?? 1) > engine) return false;
        const mistakes = findDesignMistakes(design, data);
        if (mistakes.length > 0) console.warn(`Widget design ${design.id} left out:`, mistakes.join(', '));
        return mistakes.length === 0;
    });
    await PrayerNotification?.setSlots?.(JSON.stringify({ designs }), JSON.stringify(data));
};
