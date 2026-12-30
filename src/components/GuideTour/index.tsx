import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard, Platform, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppButton } from '@/components/AppButton';
import { CommonStyles, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { closeGuide, finishGuide, getGuideTarget, GuideId, guideLists, GUIDES, GuideTargetId, useGuideDone, useGuideOpened, useGuideReady } from '@/services/guide';
import { isViewAsActive } from '@/services/viewAsMode';
import { FONT_SIZES, LINE_HEIGHTS, SPACING, Theme } from '@/theme';

interface Box { x: number; y: number; width: number; height: number }
/** `intro` is a word on the screen itself, with no control to frame */
type Stop = GuideTargetId | 'intro';

// The screen settles first: fonts, the reading place it opens at
const START_DELAY_MS = 500;
/** Opened by hand the screen has settled, only the surah moves its tour to the verse being read */
const OPEN_DELAY_MS = 60;
/** One frame and a bit, for a scroll to land before measuring again */
const SCROLL_SETTLE_MS = 80;
const HOLE_PADDING = 6;
/** Room the card needs above or below the control */
const CARD_ROOM = 190;
const CARD_WIDTH = 340;

const TOUCH = Platform.OS !== 'web' || typeof window === 'undefined' || !window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;

const measure = (view: View) => new Promise<Box>(resolve => {
    view.measureInWindow((x, y, width, height) => resolve({ x, y, width, height }));
});

const isOutside = (box: Box, area: Box) => box.y < area.y || box.y + box.height > area.y + area.height;

/** Scrolls a control that is out of sight into view */
const reveal = async (target: View, box: Box, area: Box) => {
    if (Platform.OS === 'web') {
        (target as unknown as HTMLElement).scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    } else {
        const middle = box.x + box.width / 2;
        let list: { top: number; height: number; scrollBy: (distance: number) => void } | null = null;
        // The outermost list mounts last; the pages waiting on either side are out by their x
        for (const { box: view, scrollBy } of guideLists) {
            const place = await measure(view);
            if (middle >= place.x && middle <= place.x + place.width) list = { top: place.y, height: place.height, scrollBy };
        }
        const cut = !!list && ((box.y < list.top && box.y + box.height > list.top)
            || (box.y < list.top + list.height && box.y + box.height > list.top + list.height));
        if (!list || !(cut || isOutside(box, area))) return;
        list.scrollBy(box.y - list.top - Math.max(0, Math.min(list.height / 3, list.height - box.height)));
    }
    await new Promise(resolve => setTimeout(resolve, SCROLL_SETTLE_MS));
};

/** Points out the open screen's main controls one by one */
export const GuideTour: React.FC<{ id: GuideId }> = ({ id }) => {
    const done = useGuideDone(id);
    const ready = useGuideReady(id);
    const opened = useGuideOpened(id);
    useEffect(() => () => closeGuide(id), [id]);
    // Televisions move a focus around instead of touching, and it could not get out of the tour
    if (Platform.isTV) return null;
    if (opened) return <Tour key="opened" id={id} opened />;
    if (done || !ready || isViewAsActive()) return null;
    return <Tour key="first" id={id} opened={false} />;
};

const Tour: React.FC<{ id: GuideId; opened: boolean }> = ({ id, opened }) => {
    const { common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { width: windowWidth, height: windowHeight } = useWindowDimensions();
    const layer = useRef<View>(null);
    const [stops, setStops] = useState<Stop[] | null>(null);
    const [index, setIndex] = useState(0);
    // Carries its stop, so the card's text never changes before the frame has moved
    const [place, setPlace] = useState<{ stop: Stop; hole: Box | null; layer: Box } | null>(null);
    const stop = stops?.[index];

    useEffect(() => {
        // What this device or these settings don't show (hidden shortcuts, no speech recognition) is left out
        if (opened) Keyboard.dismiss();
        const timer = setTimeout(() => {
            const found = (GUIDES[id] as readonly GuideTargetId[]).filter(target => getGuideTarget(target));
            setStops(opened ? ['intro', ...found] : found);
        }, opened ? OPEN_DELAY_MS : START_DELAY_MS);
        return () => clearTimeout(timer);
    }, [id, opened]);

    // Every stop left was dropped below
    useEffect(() => { if (stops && !stop) finishGuide(id); }, [id, stops, stop]);

    useEffect(() => {
        if (!stop) return;
        let cancelled = false;
        const find = async () => {
            if (!layer.current) return finishGuide(id);
            const area = await measure(layer.current);
            if (stop === 'intro') {
                if (!cancelled) setPlace({ stop, layer: area, hole: null });
                return;
            }
            const target = getGuideTarget(stop);
            let box = target && await measure(target);
            if (cancelled) return;
            if (target && box) {
                await reveal(target, box, area);
                box = await measure(target);
            }
            if (cancelled) return;
            // Gone since the start, or out of reach
            if (!box?.width || !box.height || box.y >= area.y + area.height || box.y + box.height <= area.y) {
                setStops(current => current && current.filter(other => other !== stop));
                return;
            }
            // Whole pixels, or thin light lines show between the shades
            setPlace({
                stop,
                layer: area,
                hole: {
                    x: Math.round(box.x - area.x) - HOLE_PADDING,
                    y: Math.round(box.y - area.y) - HOLE_PADDING,
                    width: Math.round(box.width) + HOLE_PADDING * 2,
                    height: Math.round(box.height) + HOLE_PADDING * 2,
                },
            });
        };
        void find();
        return () => { cancelled = true; };
    }, [id, stop, windowWidth, windowHeight]);

    useEffect(() => {
        if (Platform.OS !== 'android' || !stop) return;
        const handler = BackHandler.addEventListener('hardwareBackPress', () => {
            finishGuide(id);
            return true;
        });
        return () => handler.remove();
    }, [id, stop]);

    if (!stops) return null;

    const shown = place?.stop;
    const shownIndex = shown ? Math.max(0, stops.indexOf(shown)) : 0;
    const last = shownIndex === stops.length - 1;
    const next = () => (last ? finishGuide(id) : setIndex(shownIndex + 1));
    const hole = place?.hole;
    const area = place?.layer;
    const cardWidth = area ? Math.min(CARD_WIDTH, area.width - SPACING.md * 2) : 0;
    const texts = shown === 'intro' ? `guide.intro.${id}` : `guide.stops.${shown}`;
    const cardPlace = () => {
        if (!hole || !area) return null;
        if (area.height - (hole.y + hole.height) >= CARD_ROOM) return { top: hole.y + hole.height + SPACING.md };
        if (hole.y >= CARD_ROOM) return { bottom: area.height - hole.y + SPACING.md };
        // A control as tall as the screen: over its lower end
        return { bottom: SPACING.md };
    };

    return (
        <View ref={layer} collapsable={false} style={styles.layer} accessibilityViewIsModal>
            {area && shown && (
                <>
                    {/* Four shades around the control instead of a mask, which needs no drawing library */}
                    {hole ? (
                        <>
                            <View style={[styles.shade, { top: 0, left: 0, right: 0, height: Math.max(0, hole.y) }]} />
                            <View style={[styles.shade, { top: hole.y + hole.height, left: 0, right: 0, bottom: 0 }]} />
                            <View style={[styles.shade, { top: hole.y, left: 0, width: Math.max(0, hole.x), height: hole.height }]} />
                            <View style={[styles.shade, { top: hole.y, left: hole.x + hole.width, right: 0, height: hole.height }]} />
                            <View style={[styles.frame, { top: hole.y, left: hole.x, width: hole.width, height: hole.height }]} />
                        </>
                    ) : <View style={[styles.shade, StyleSheet.absoluteFill]} />}
                    <View style={hole ? StyleSheet.absoluteFill : styles.centre} pointerEvents="box-none">
                        <View
                            style={[
                                styles.card,
                                { width: cardWidth },
                                hole && {
                                    position: 'absolute',
                                    left: Math.min(Math.max(SPACING.md, hole.x + hole.width / 2 - cardWidth / 2), area.width - cardWidth - SPACING.md),
                                },
                                cardPlace(),
                            ]}
                            accessibilityLiveRegion="polite"
                        >
                            <Text style={common.title}>{t(`${texts}.title`)}</Text>
                            <Text style={styles.text}>{t(`${texts}.${shown === 'verse-word' && !TOUCH ? 'hover' : 'text'}`)}</Text>
                            <View style={styles.foot}>
                                <Text style={common.smallText}>{shownIndex + 1} / {stops.length}</Text>
                                <View style={styles.buttons}>
                                    {!last && (
                                        <TouchableOpacity style={styles.skip} onPress={() => finishGuide(id)} accessibilityRole="button">
                                            <Text style={styles.skipText}>{t('welcome.skip')}</Text>
                                        </TouchableOpacity>
                                    )}
                                    <AppButton title={t(last ? 'common.ok' : 'welcome.next')} onPress={next} />
                                </View>
                            </View>
                        </View>
                    </View>
                </>
            )}
        </View>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    // Also keeps touches from the screen underneath
    layer: { ...StyleSheet.absoluteFillObject, zIndex: 20, overflow: 'hidden' },
    shade: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.65)' },
    frame: { position: 'absolute', borderWidth: 2, borderColor: theme.accent },
    centre: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
    card: { ...common.groupCard, padding: SPACING.md },
    text: { fontSize: FONT_SIZES.medium, lineHeight: LINE_HEIGHTS.medium, color: theme.text },
    foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: SPACING.md },
    buttons: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
    skip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: SPACING.sm },
    skipText: { fontSize: FONT_SIZES.medium, color: theme.textSecondary },
});
