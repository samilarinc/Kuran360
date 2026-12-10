import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, LayoutChangeEvent } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { SiyerMarker } from '@/components/SiyerMarker';
import { useWebDragScroll } from '@/hooks/useWebDragScroll';
import { SIYER_PERIODS, SiyerEvent, SiyerPeriod, siyerPeriodSpan } from '@/data/siyer';
import { FONT_SIZES, SPACING, Theme } from '@/theme';

interface SiyerHorizontalTimelineProps {
    events: SiyerEvent[];
    selectedId: string;
    onSelect: (event: SiyerEvent) => void;
    yearLabel: (event: SiyerEvent) => string;
    periodLabel: (period: SiyerPeriod) => string;
    title: (event: SiyerEvent) => string;
}

/** Width of one event's column on the axis */
const COLUMN = 112;
const MARKER = 10;
const MARKER_SELECTED = 15;
/** Display serif for the years and period names; bundled in fixed weights, so never paired with fontWeight */
const DISPLAY_BOLD = 'MarkaziText_700Bold';

/**
 * The events side by side on a horizontal axis, grouped under their periods; the selected one stays in view.
 * Columns are evenly spaced, not to scale: the eras before and after span centuries.
 */
export const SiyerHorizontalTimeline: React.FC<SiyerHorizontalTimelineProps> = ({
    events, selectedId, onSelect, yearLabel, periodLabel, title,
}) => {
    const styles = useThemedStyles(createStyles);
    const scroll = useRef<ScrollView>(null);
    const [width, setWidth] = useState(0);
    useWebDragScroll(scroll);

    useEffect(() => {
        const index = events.findIndex(event => event.id === selectedId);
        if (index < 0 || !width) return;
        scroll.current?.scrollTo({ x: Math.max(0, index * COLUMN - (width - COLUMN) / 2), animated: true });
    }, [selectedId, width, events]);

    return (
        <View style={styles.frame}>
            <ScrollView
                ref={scroll}
                horizontal
                showsHorizontalScrollIndicator={false}
                onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
                contentContainerStyle={styles.content}
            >
                {SIYER_PERIODS.map(period => {
                    const inPeriod = events.filter(event => event.period === period);
                    if (inPeriod.length === 0) return null;
                    const current = inPeriod.some(event => event.id === selectedId);
                    return (
                        <View key={period}>
                            <View style={styles.period}>
                                <Text style={[styles.periodLabel, current && styles.periodLabelCurrent]} numberOfLines={1}>
                                    {periodLabel(period)}
                                </Text>
                                <Text style={styles.periodSpan} numberOfLines={1}>{siyerPeriodSpan(period)}</Text>
                            </View>
                            <View style={[styles.band, current && styles.bandCurrent]} />
                            <View style={styles.row}>
                                {inPeriod.map(event => {
                                    const selected = event.id === selectedId;
                                    return (
                                        <TouchableOpacity
                                            key={event.id}
                                            style={styles.column}
                                            onPress={() => onSelect(event)}
                                            accessibilityRole="button"
                                            accessibilityState={{ selected }}
                                        >
                                            <Text style={[styles.year, selected && styles.yearSelected]} numberOfLines={1}>
                                                {yearLabel(event)}
                                            </Text>
                                            <View style={styles.axis}>
                                                <View style={styles.line} />
                                                <SiyerMarker size={selected ? MARKER_SELECTED : MARKER} filled={selected} />
                                            </View>
                                            <Text style={[styles.title, selected && styles.titleSelected]} numberOfLines={3}>
                                                {title(event)}
                                            </Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>
                        </View>
                    );
                })}
            </ScrollView>
        </View>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) =>
    StyleSheet.create({
        frame: {
            marginTop: SPACING.sm,
            borderBottomWidth: 1,
            borderBottomColor: theme.border,
        },
        content: {
            paddingHorizontal: SPACING.md,
            paddingTop: SPACING.sm,
            paddingBottom: SPACING.md,
        },
        period: {
            flexDirection: 'row',
            alignItems: 'baseline',
            gap: SPACING.sm,
            paddingHorizontal: SPACING.sm,
        },
        periodLabel: {
            fontFamily: DISPLAY_BOLD,
            fontSize: 20,
            lineHeight: 24,
            color: theme.textSecondary,
        },
        periodLabelCurrent: {
            color: theme.text,
        },
        periodSpan: {
            ...common.smallText,
            color: theme.accent,
        },
        // The period's reach along the axis, a hairline that turns gilded under the current period
        band: {
            height: 2,
            marginHorizontal: SPACING.xs,
            marginTop: 2,
            marginBottom: SPACING.sm,
            backgroundColor: theme.border,
        },
        bandCurrent: {
            backgroundColor: theme.accent,
        },
        row: {
            flexDirection: 'row',
        },
        column: {
            width: COLUMN,
            alignItems: 'center',
            paddingHorizontal: SPACING.xs,
        },
        year: {
            fontFamily: DISPLAY_BOLD,
            fontSize: 18,
            lineHeight: 22,
            color: theme.textSecondary,
        },
        yearSelected: {
            fontSize: 22,
            color: theme.accent,
        },
        axis: {
            width: '100%',
            height: MARKER_SELECTED + 8,
            alignItems: 'center',
            justifyContent: 'center',
        },
        line: {
            position: 'absolute',
            left: -SPACING.xs,
            right: -SPACING.xs,
            height: 1,
            backgroundColor: theme.accent + '66',
        },
        title: {
            ...common.smallText,
            textAlign: 'center',
            marginTop: SPACING.xs,
            minHeight: FONT_SIZES.small * 1.4 * 3,
        },
        titleSelected: {
            color: theme.text,
            fontWeight: '700',
        },
    });
