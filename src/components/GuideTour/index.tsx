import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppButton } from '@/components/AppButton';
import { CommonStyles, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { finishGuide, getGuideTarget, GuideId, GUIDES, GuideTargetId, scrollGuide, useGuideDone, useGuideReady } from '@/services/guide';
import { isViewAsActive } from '@/services/viewAsMode';
import { FONT_SIZES, LINE_HEIGHTS, SPACING, Theme } from '@/theme';

interface Box { x: number; y: number; width: number; height: number }

// The screen settles first: fonts, the reading place it opens at
const START_DELAY_MS = 500;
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

/** Points out the open screen's main controls one by one, once */
export const GuideTour: React.FC<{ id: GuideId }> = ({ id }) => {
    const done = useGuideDone(id);
    const ready = useGuideReady(id);
    // Televisions move a focus around instead of touching, and it could not get out of the tour
    if (done || !ready || Platform.isTV || isViewAsActive()) return null;
    return <Tour id={id} />;
};

const Tour: React.FC<{ id: GuideId }> = ({ id }) => {
    const { common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { width: windowWidth, height: windowHeight } = useWindowDimensions();
    const layer = useRef<View>(null);
    const [stops, setStops] = useState<GuideTargetId[] | null>(null);
    const [index, setIndex] = useState(0);
    // Carries its stop, so the card's text never changes before the frame has moved
    const [place, setPlace] = useState<{ stop: GuideTargetId; hole: Box; layer: Box } | null>(null);
    const stop = stops?.[index];

    useEffect(() => {
        // What this device or these settings don't show (hidden shortcuts, no speech recognition) is left out
        const timer = setTimeout(() => setStops(GUIDES[id].filter(target => getGuideTarget(target))), START_DELAY_MS);
        return () => clearTimeout(timer);
    }, [id]);

    useEffect(() => {
        if (!stop) return;
        let cancelled = false;
        const find = async () => {
            const target = getGuideTarget(stop);
            if (!target || !layer.current) return finishGuide(id);
            const area = await measure(layer.current);
            let box = await measure(target);
            const top = box.y - area.y;
            if (top < 0 || top + box.height > area.height) {
                scrollGuide(top - area.height / 3);
                await new Promise(resolve => setTimeout(resolve, SCROLL_SETTLE_MS));
                box = await measure(target);
            }
            if (cancelled) return;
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
    const shownIndex = shown ? stops.indexOf(shown) : 0;
    const last = shownIndex === stops.length - 1;
    const next = () => (last ? finishGuide(id) : setIndex(shownIndex + 1));
    const hole = place?.hole;
    const area = place?.layer;
    const cardWidth = area ? Math.min(CARD_WIDTH, area.width - SPACING.md * 2) : 0;
    const below = !!hole && !!area && area.height - (hole.y + hole.height) >= CARD_ROOM;

    return (
        <View ref={layer} collapsable={false} style={styles.layer} accessibilityViewIsModal>
            {hole && area && shown && (
                <>
                    {/* Four shades around the control instead of a mask, which needs no drawing library */}
                    <View style={[styles.shade, { top: 0, left: 0, right: 0, height: Math.max(0, hole.y) }]} />
                    <View style={[styles.shade, { top: hole.y + hole.height, left: 0, right: 0, bottom: 0 }]} />
                    <View style={[styles.shade, { top: hole.y, left: 0, width: Math.max(0, hole.x), height: hole.height }]} />
                    <View style={[styles.shade, { top: hole.y, left: hole.x + hole.width, right: 0, height: hole.height }]} />
                    <View style={[styles.frame, { top: hole.y, left: hole.x, width: hole.width, height: hole.height }]} />
                    <View
                        style={[
                            styles.card,
                            {
                                width: cardWidth,
                                left: Math.min(Math.max(SPACING.md, hole.x + hole.width / 2 - cardWidth / 2), area.width - cardWidth - SPACING.md),
                            },
                            below ? { top: hole.y + hole.height + SPACING.md } : { bottom: Math.max(SPACING.md, area.height - hole.y + SPACING.md) },
                        ]}
                        accessibilityLiveRegion="polite"
                    >
                        <Text style={common.title}>{t(`guide.stops.${shown}.title`)}</Text>
                        <Text style={styles.text}>{t(`guide.stops.${shown}.${shown === 'verse-word' && !TOUCH ? 'hover' : 'text'}`)}</Text>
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
    card: { ...common.groupCard, position: 'absolute', padding: SPACING.md },
    text: { fontSize: FONT_SIZES.medium, lineHeight: LINE_HEIGHTS.medium, color: theme.text },
    foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: SPACING.md },
    buttons: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
    skip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: SPACING.sm },
    skipText: { fontSize: FONT_SIZES.medium, color: theme.textSecondary },
});
