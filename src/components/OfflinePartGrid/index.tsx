import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { ProgressBar } from '@/components/ProgressBar';
import { guideTarget } from '@/services/guide';
import { FONT_SIZES, SPACING, Theme } from '@/theme';

export type PartCellState = 'downloaded' | 'downloading' | 'queued' | 'partial' | 'none';

export interface PartCellItem {
    key: string;
    number: number;
    /** Small line under the number (a surah's name) */
    caption?: string;
    state: PartCellState;
    /** 0–100: the share of its files on the device */
    percent: number;
    accessibilityLabel: string;
}

interface OfflinePartGridProps {
    items: PartCellItem[];
    columns: number;
    /** Width the grid fills */
    width: number;
    onPress: (item: PartCellItem) => void;
}

const GAP = SPACING.sm;

/**
 * The juz or surahs of a reciter as tiles, in the hatim grid's cell language: an empty card when nothing is on the
 * device, filled ink green when downloaded, a bar along the bottom while some of it is (gilded while it downloads).
 */
export const OfflinePartGrid: React.FC<OfflinePartGridProps> = ({ items, columns, width, onPress }) => {
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const size = Math.floor((width - GAP * (columns - 1)) / columns);

    return (
        <View style={styles.grid}>
            {items.map((item, index) => {
                const filled = item.state === 'downloaded';
                const onColor = filled ? theme.headerText : theme.text;
                return (
                    <TouchableOpacity
                        key={item.key}
                        ref={index === 0 ? guideTarget('offline-audio-part') : undefined}
                        style={[
                            common.partCell,
                            { width: size, height: item.caption ? size + SPACING.md : size },
                            filled && styles.filled,
                            item.state === 'queued' && styles.queued,
                        ]}
                        onPress={() => onPress(item)}
                        accessibilityRole="button"
                        accessibilityLabel={item.accessibilityLabel}
                        activeOpacity={0.7}
                    >
                        <Text style={[styles.number, { color: onColor }]}>{item.number}</Text>
                        {!!item.caption && (
                            <Text style={[styles.caption, { color: filled ? theme.headerText + 'CC' : theme.textSecondary }]} numberOfLines={1}>
                                {item.caption}
                            </Text>
                        )}
                        {(item.state === 'downloading' || item.state === 'partial' || item.state === 'queued') && (
                            <ProgressBar
                                progress={item.percent}
                                height={4}
                                trackColor={theme.border}
                                fillColor={item.state === 'downloading' ? theme.accent : theme.primary}
                                style={common.partCellBar}
                            />
                        )}
                    </TouchableOpacity>
                );
            })}
        </View>
    );
};

const createStyles = (theme: Theme, _common: CommonStyles) => StyleSheet.create({
    grid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: GAP,
    },
    filled: {
        backgroundColor: theme.primary,
        borderColor: theme.primary,
    },
    // Waiting its turn in the queue
    queued: {
        borderColor: theme.accent,
        borderStyle: 'dashed',
    },
    number: {
        fontSize: FONT_SIZES.large,
        fontWeight: '700',
        fontVariant: ['tabular-nums'],
    },
    caption: {
        fontSize: 10,
        marginTop: 2,
        maxWidth: '100%',
    },
});
