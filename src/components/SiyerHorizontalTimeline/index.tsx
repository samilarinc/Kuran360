import React, { useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, LayoutChangeEvent } from 'react-native';
import { useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { SIYER_PERIODS, SiyerEvent, SiyerPeriod } from '@/data/siyer';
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
const COLUMN = 128;
const DOT = 14;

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

    useEffect(() => {
        const index = events.findIndex(event => event.id === selectedId);
        if (index < 0 || !width) return;
        scroll.current?.scrollTo({ x: Math.max(0, index * COLUMN - (width - COLUMN) / 2), animated: true });
    }, [selectedId, width, events]);

    return (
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
                return (
                    <View key={period} style={styles.period}>
                        <Text style={styles.periodLabel} numberOfLines={1}>{periodLabel(period)}</Text>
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
                                        <Text style={[styles.year, selected && styles.yearSelected]} numberOfLines={1}>{yearLabel(event)}</Text>
                                        <View style={styles.axis}>
                                            <View style={styles.line} />
                                            <View style={[styles.dot, selected && styles.dotSelected]} />
                                        </View>
                                        <Text style={[styles.title, selected && styles.titleSelected]} numberOfLines={3}>{title(event)}</Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    </View>
                );
            })}
        </ScrollView>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) =>
    StyleSheet.create({
        content: {
            paddingHorizontal: SPACING.md,
            paddingVertical: SPACING.sm,
        },
        period: {
            borderLeftWidth: 1,
            borderLeftColor: theme.border,
        },
        periodLabel: {
            ...common.sectionLabel,
            paddingHorizontal: SPACING.sm,
            marginBottom: SPACING.xs,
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
            fontSize: FONT_SIZES.small + 1,
            fontWeight: '700',
            color: theme.textSecondary,
            marginBottom: SPACING.xs,
        },
        yearSelected: {
            color: theme.accent,
        },
        axis: {
            width: '100%',
            height: DOT + 4,
            alignItems: 'center',
            justifyContent: 'center',
        },
        line: {
            position: 'absolute',
            left: -SPACING.xs,
            right: -SPACING.xs,
            height: 2,
            backgroundColor: theme.border,
        },
        dot: {
            width: DOT,
            height: DOT,
            borderRadius: DOT / 2,
            borderWidth: 2,
            borderColor: theme.accent,
            backgroundColor: theme.background,
        },
        dotSelected: {
            backgroundColor: theme.accent,
            transform: [{ scale: 1.25 }],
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
