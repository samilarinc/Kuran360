import React, { useRef, useState } from 'react';
import { GestureResponderEvent, LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useThemedStyles } from '@/contexts/ThemeContext';
import { FONT_SIZES, LINE_HEIGHTS, SPACING, Theme } from '@/theme';
import { getSurahNameByNumber } from '@/utils/surahName';

const EDGE_HEIGHT = 46;
const EMPTY_BAR = 4;
const MIN_BAR = 8;

interface SurahEdgeProps {
    /** How many results each surah has, in mushaf order */
    counts: number[];
    /** How many surahs have been searched so far: the edge grows with it */
    scanned: number;
    selectedSurah: number | null;
    /** The surah tapped, or null when the selected one is tapped again */
    onSelect: (surahNumber: number | null) => void;
}

/** The mushaf's edge under the searched word: a gilded thread for each surah, longer where the word occurs more */
export const SurahEdge: React.FC<SurahEdgeProps> = ({ counts, scanned, selectedSurah, onSelect }) => {
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const width = useRef(0);
    // The surah under the finger or the mouse
    const [pointed, setPointed] = useState<number | null>(null);

    const most = Math.max(1, ...counts);
    const total = counts.reduce((sum, count) => sum + count, 0);

    // The threads are thinner than a fingertip: a touch takes the nearest surah that has results
    const surahAt = (x: number): number | null => {
        if (!width.current) return null;
        const at = Math.floor((x / width.current) * counts.length);
        let nearest: number | null = null;
        counts.forEach((count, index) => {
            if (count > 0 && (nearest === null || Math.abs(index - at) < Math.abs(nearest - 1 - at))) nearest = index + 1;
        });
        return nearest;
    };
    const point = (event: GestureResponderEvent) => setPointed(surahAt(event.nativeEvent.locationX));
    const named = pointed ?? selectedSurah;

    return (
        // Screen readers choose the surah from the filter below, which lists the same counts
        <View>
            <View
                style={styles.edge}
                onLayout={(event: LayoutChangeEvent) => { width.current = event.nativeEvent.layout.width; }}
                onStartShouldSetResponder={() => true}
                onResponderGrant={point}
                onResponderMove={point}
                onResponderRelease={event => {
                    const surah = surahAt(event.nativeEvent.locationX);
                    setPointed(null);
                    if (surah !== null) onSelect(surah === selectedSurah ? null : surah);
                }}
                onResponderTerminate={() => setPointed(null)}
                onPointerMove={event => {
                    if (event.nativeEvent.pointerType === 'mouse') setPointed(surahAt(event.nativeEvent.offsetX));
                }}
                onPointerLeave={() => setPointed(null)}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                aria-hidden
            >
                {counts.map((count, index) => (
                    <View
                        key={index}
                        style={[
                            styles.thread,
                            (count === 0 || (selectedSurah !== null && selectedSurah !== index + 1)) && styles.threadFaint,
                            {
                                height: index >= scanned ? 0
                                    : count === 0 ? EMPTY_BAR
                                        : MIN_BAR + (EDGE_HEIGHT - MIN_BAR) * Math.sqrt(count / most),
                            },
                        ]}
                    />
                ))}
            </View>
            <View style={styles.caption}>
                <Text style={styles.end} numberOfLines={1}>{getSurahNameByNumber(t, 1)}</Text>
                <Text style={styles.count} numberOfLines={1} accessibilityLiveRegion="polite">
                    {named
                        ? t('searchScreen.surahResults', { surahName: getSurahNameByNumber(t, named), count: counts[named - 1] })
                        : t('searchScreen.resultsCount', { count: total })}
                </Text>
                <Text style={[styles.end, styles.endRight]} numberOfLines={1}>{getSurahNameByNumber(t, counts.length)}</Text>
            </View>
        </View>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    edge: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 1,
        height: EDGE_HEIGHT,
    },
    thread: {
        flex: 1,
        backgroundColor: theme.accent,
        borderBottomLeftRadius: 1,
        borderBottomRightRadius: 1,
        pointerEvents: 'none',
    },
    threadFaint: { opacity: 0.3 },
    caption: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
    },
    end: {
        flex: 1,
        fontSize: FONT_SIZES.small,
        lineHeight: LINE_HEIGHTS.small,
        color: theme.textSecondary,
    },
    endRight: { textAlign: 'right' },
    count: {
        fontSize: 14,
        fontWeight: '600',
        color: theme.text,
        fontVariant: ['tabular-nums'],
    },
});
