import { Linking } from 'react-native';
import type { TFunction } from 'i18next';
import * as FileSystem from 'expo-file-system/legacy';
import { DARK_COLORS, LIGHT_COLORS } from '@/theme';
import { PrayerNotification, SlotData, SlotDesign, SlotNode, SlotSize } from '../../modules/prayer-notification';

/**
 * For the dev app only: a design with every kind of node and live part in the four sizes, and links that place it, to
 * see on a phone or emulator whether the widget slots work: kuran360://slot-test/small (wide, tall, large, tile).
 */

const ID = 'showcase';
const SIZES: SlotSize[] = ['small', 'wide', 'tall', 'large'];
const IMAGE = `${FileSystem.documentDirectory}slot-showcase.png`;
/** A green gradient, 24x24 */
const IMAGE_DATA = 'iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAIAAABvFaqvAAAFVUlEQVR42gXBQce1wAIA4H5Jq1atWuW68vnk9UqO5EiOjGOMjJExjpEjOZJX8ko+yZUWaZEWadWqVatWrVr1g+7zCKL5H8n8r2xqivlHNf9qpq6bX4b5bZmGY5qeeYOmhU2bmnduOpHpJuYjM73CBJX5bEzYmWgw/cnEgmj/V7I12f6j2H9VW9fsL93+NmzDsk3Hvnm2BW0b23dqO9x2I/uR2F5mg8J+VjZsbNTZ/mDjySaC6GqS+0d2/yqurrpfmvutu4bhmpZ7c1zLc23o3rHrUNfl7iNyvcQFmfssXFi5qHH9zsWDSyY3EETwRwJ/ZaAr4EsF3xowdGAa4GYBywG2B+4QOBi4FDw48CIAEvDMACwAqoDfANwBMoBgAlQQ0V8J6TL6UtC3igwNmTq6GciykO2gu4cciFyMHhR5HIEIPRMEM4QK5FcIN4h0KBgQnRATRKJL5Esm3woxVGJq5KYTyyC2Re4OcTziQvLAxKMEcPKMCEwIyohfEFwR0pCgI3QgbCIvQWRfEvuWmaEwU2U3jVk6sw12t5jjMNdjD8g8zABlT85gxFDC/IzhgpGKBQ2jHWMDe02MC2L4LYWGHJpKeFNDSwttPbwboWOFrhM+vNCDIcDhk4aQhygK/STEWUiKMKhC2oSsC19DyKcwFMTYkGJTjm9KbKmxrcV3PXaM2LXihxN7Xgxg/MQxpDHisR/FOIlJFgdFTKuYNfGri/kQh1P8FsTUlNKbnFpKaqvpXUsdPXWN9GGlnpMCL33CFOIU0dTnKY5SkqRBltIiZVX6alLepeGQvqc0EsT8JuWWnNtKfldzR8tdPX8YuWflwMmfXg5hjnDu0xzznER5kOQ0y1mRv6qcN3nY5e8hj6Y8FsTSkkpbLu9K6ailq5UPvfSMEljl0ymhVyJY+rjEtCS8DKKSJiXLyldR8qoMm/LdldFQxlP5EcTaluq7XDtK7ar1Q6s9vQZG/bRq6NTIq31YY1wTWge8plHNkvqV1byow6p+N3XU1fFQf6Y6EcT2LrWO3LpK+1BbT2uB3j6NFlotclrfazFsCW4D2lLesqh9JS3P2rBo31UbNW3ctZ+hTaY2FcTekXpX7h9K76k90Pqn3kOjR1bvOz32egL7APeU9oz3r6jnSR9m/bvoo6qPm/7T9cnQp1P/I4ijK40PefSUEajjUxuhPiJj9K0ROyPxxgCOFI+Mji8+8mgMk/GdjVExxtX4acakG9Nh/JnGTBDnhzR78gyU+anOUJuRPvvGjK2ZOHPgzRTODM8vOnM+h9H8TuYom+Ni/lRz0sxpN/8MczbNuSAunrQAeXkqC1QXpC2+vmBjIdYSOAv1FgaXF144XUK+vKMlSpY4Wz7FklRL2iw/3ZINSz4tv4K4Aml9yitUVqSuvrZifSXGGlgrdVbmrS+4cryGdH3zNYrWOFk/2ZoUa1qtP82adWs+rL/TWgji9pQ2KG9I2Xx1w9pG9C0wNmptzNle3sbhFuLtTbeIb3G0fZItyba02H6qLWu2vNt+h62YtlIQdyjtSN59ZcfqTrQ90Hdq7MzaX87OvT2E+xvvEd1jvn+iPUn2NNt/ij2r9rzZf7u9GPZy2v8J4oGkw5cPrBxEPQLtoPrBjONlHdw5Qu94wyPCR0yPDz+S6EiT4yc7suLIq+O3OYruKIfj33RUgnj60onlkyhnoJ5UO5l+voyTW2fonG/vjOAZ4/NDz4SfaXT+JGeWnXlx/lZn0Zxld/4bzmo6a0G8sHQR+QqUi6oX066XfnHjCq3r7VyRd8Xw+uAroVfKr5/oypIrz67f4iqqq2yuf91VDVc9Xf/7PwZPBi5guvnTAAAAAElFTkSuQmCC';
const STAR = 'M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z';
/** Arcs and curves, outlined */
const CLOCK_FACE = 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 7v5q0 1 1 1.5l3 1.5';

const row = (children: SlotNode[], gap = 6): SlotNode => ({ type: 'row', width: 'fill', gap, alignX: 'between', alignY: 'center', children });
const text = (value: string, size = 12): SlotNode => ({ type: 'text', text: value, size, minSize: 6, color: 'ink' });

const clock: SlotNode = { type: 'clock', size: 24, color: 'ink' };
const mecca: SlotNode = { type: 'clock', zone: 'Asia/Riyadh', format: ['EEE h:mm:ss a', 'EEE HH:mm:ss'], size: 11, color: 'gilding' };
const countdown: SlotNode = { type: 'countdown', size: 18, color: 'gilding' };
const countup: SlotNode = { type: 'countup', size: 14, color: 'ink' };
const icons: SlotNode = {
    type: 'row', gap: 4, alignY: 'center',
    children: [
        { type: 'icon', path: STAR, width: 18, height: 18, color: 'gilding' },
        { type: 'icon', path: CLOCK_FACE, width: 18, height: 18, strokeWidth: 2, color: 'ink' },
        { type: 'image', src: IMAGE, width: 26, height: 18, fit: 'cover', radius: 5 },
    ],
};
const line: SlotNode = { type: 'line', color: 'track', thickness: 2 };
/** How much of the current prayer's time has passed */
const passed: SlotNode = { type: 'progress', value: '{now}', min: '{currentAt}', max: '{nextAt}', color: 'gilding', track: 'track', thickness: 6 };
const verse: SlotNode = { type: 'text', text: '{verseArabic}', font: 'arabic', size: 20, minSize: 9, maxLines: 2, lineSpacing: 1.1, width: 'fill', align: 'start', color: 'ink' };
/** Counts today's taps; the star appears from three on, the box turns to gilding at five */
const counter: SlotNode = {
    type: 'ring', width: 56, height: 56, value: '{today}', max: 10, thickness: 5, color: 'gilding', track: 'track', alignX: 'center', alignY: 'center',
    tap: [{ add: 'today', modulo: 11 }, { add: 'total' }], description: '{today}',
    children: [{ type: 'text', text: '{today}', font: 'bold', size: 20, color: 'ink' }],
};
const star: SlotNode = { type: 'icon', path: STAR, width: 16, height: 16, color: 'gilding', when: [['{today}', '>=', 3], ['{today}', '<', 11]] };
const button = (label: string, tap: SlotNode['tap']): SlotNode => ({
    type: 'box', pad: [8, 4], radius: 8, stroke: 'gilding', tap, description: label, children: [text(label, 11)],
});
const reset = button('0', [{ reset: 'today' }, { reset: 'total' }]);
/** Counts one and opens the dhikr counter; then only opens the calendar */
const countAndOpen = button('+1 ›', [{ add: 'total' }, { open: 'zikirmatik' }]);
const open = button('›', { open: 'hijri-calendar?widget={widget}&q=%C5%9F%20a' });
const facts = text('{width}×{height} #{widget} · {step} · {total}', 10);

const panel = (children: SlotNode[]): SlotNode => ({
    type: 'column', fill: 'paper', stroke: 'gilding', strokeWidth: 1, radius: 20, pad: 12, gap: 6, alignY: 'between', children,
});

/** `{step}` turns from 1 to 2 two minutes after the app was opened */
export const loadSlotShowcase = async (t: TFunction): Promise<{ design: SlotDesign; data: SlotData }> => {
    await FileSystem.writeAsStringAsync(IMAGE, IMAGE_DATA, { encoding: FileSystem.EncodingType.Base64 });
    const design: SlotDesign = {
        id: ID,
        variables: { total: 0, today: { first: 0, daily: true } },
        description: '{date}, {total}',
        path: 'prayer-times',
        colors: {
            paper: [LIGHT_COLORS.background, DARK_COLORS.background],
            ink: [LIGHT_COLORS.text, DARK_COLORS.text],
            gilding: [LIGHT_COLORS.accent, DARK_COLORS.accent],
            track: ['#33966B22', '#33D2A857'],
        },
        views: {
            small: {
                base: [160, 160],
                root: panel([row([clock, star]), row([counter, { type: 'column', gap: 4, alignX: 'end', children: [countdown, reset] }]), passed, facts]),
                // Widened, its look changes
                sizes: [{ minWidth: 240, base: [330, 160], root: panel([row([clock, icons, countdown]), verse, passed, facts]) }],
            },
            wide: {
                base: [330, 160],
                root: panel([
                    row([clock, icons, star, countdown]),
                    row([counter, { ...verse, width: undefined, weight: 1 }, { type: 'progress', vertical: true, width: 6, height: 50, value: '{today}', max: 10, color: 'gilding', track: 'track' }]),
                    row([facts, reset, countAndOpen, open]),
                    passed,
                ]),
            },
            tall: {
                base: [160, 330],
                root: panel([clock, mecca, line, row([{ ...text('{until}'), weight: 1 }, countdown]), row([text('{current}'), countup]), passed, verse, row([counter, star, { type: 'column', gap: 6, alignX: 'end', children: [reset, countAndOpen] }]), row([icons, open]), facts]),
            },
            large: {
                base: [330, 330],
                root: panel([
                    row([clock, { type: 'column', alignX: 'end', gap: 2, children: [text('{date}'), text('{hijri}', 11), mecca] }]),
                    line,
                    row([{ ...text('{until}'), weight: 1 }, countdown]),
                    row([text('{current}'), countup]),
                    passed,
                    row([0, 1, 2, 3, 4, 5].map((i): SlotNode => ({
                        type: 'column', weight: 1, alignX: 'center', gap: 2, pad: 3, radius: 6,
                        children: [
                            text(`{label${i}}`, 10),
                            text(`{time${i}}`, 12),
                            { type: 'line', width: 20, color: 'gilding', thickness: 2, when: ['{currentIndex}', i] },
                        ],
                    })), 2),
                    verse,
                    row([counter, star, icons, reset, countAndOpen, open]),
                    row([text(t('zikirmatik.title')), facts]),
                ]),
            },
        },
    };
    return { design, data: { values: { step: 1 }, timeline: [{ at: Date.now() + 2 * 60_000, values: { step: 2 } }] } };
};

let initialLinkRead = false;

/** Places the showcase for the links above, once the designs are `synced`; returns a function that stops it */
export const followSlotTestLinks = (synced: Promise<void>, t: TFunction): (() => void) => {
    const place = async (url: string | null) => {
        const what = url?.match(/^kuran360:\/\/slot-test\/([a-z]+)$/)?.[1];
        if (!what) return;
        await synced;
        const size = SIZES.find(candidate => candidate === what);
        if (size) {
            console.log(`Widget ${size} asked for:`, await PrayerNotification?.pinSlot?.(size, ID));
        } else if (what === 'tile') {
            await PrayerNotification?.setSlotTiles?.(JSON.stringify([{ label: t('zikirmatik.title'), icon: STAR, path: 'zikirmatik' }]));
            console.log('Tile added:', await PrayerNotification?.requestSlotTile?.(0));
        }
    };
    const follow = (url: string | null) => place(url).catch(error => console.warn('Widget slot test failed:', error));
    if (!initialLinkRead) {
        initialLinkRead = true;
        Linking.getInitialURL().then(follow).catch(() => { });
    }
    const subscription = Linking.addEventListener('url', ({ url }) => { void follow(url); });
    return () => subscription.remove();
};
