import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ScrollView } from '@/components/Scrollable';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { SHARE_BACKDROPS, ShareBackdropId } from '@/utils/shareBackdrops';
import { RADIUS, SPACING, Theme } from '@/theme';
import { ShareBackdrop } from '../ShareBackdrop';

interface ShareBackdropPickerProps {
    selected: ShareBackdropId;
    onSelect: (id: ShareBackdropId) => void;
    /** The picture's size: thumbnails take its shape */
    width: number;
    height: number;
    /** Paper or binding, for the plain thumbnail */
    mode?: 'light' | 'dark';
    disabled?: boolean;
}

const THUMB_HEIGHT = 84;

/** Horizontal row of share backgrounds, each shown as a small picture of itself (verse image preview, kandil card) */
export const ShareBackdropPicker: React.FC<ShareBackdropPickerProps> = ({ selected, onSelect, width, height, mode = 'light', disabled }) => {
    const { t } = useTranslation();
    const { common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const thumbWidth = Math.round(Math.max(48, Math.min(140, THUMB_HEIGHT * (width / height))));

    return (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} nestedScrollEnabled>
            <View style={[common.rowGap, styles.row]} accessibilityRole="radiogroup">
                {SHARE_BACKDROPS.map(id => {
                    const isSelected = selected === id;
                    return (
                        <TouchableOpacity
                            key={id}
                            onPress={() => onSelect(id)}
                            disabled={disabled}
                            style={styles.item}
                            accessibilityRole="radio"
                            accessibilityState={{ selected: isSelected }}
                            accessibilityLabel={t(`share.backdrops.${id}`)}
                        >
                            <View style={[styles.thumb, { width: thumbWidth }, isSelected && styles.thumbSelected]}>
                                <ShareBackdrop
                                    id={id}
                                    width={width}
                                    height={height}
                                    displayWidth={thumbWidth}
                                    displayHeight={THUMB_HEIGHT}
                                    mode={mode}
                                />
                            </View>
                            <Text style={[styles.label, isSelected && styles.labelSelected]}>{t(`share.backdrops.${id}`)}</Text>
                        </TouchableOpacity>
                    );
                })}
            </View>
        </ScrollView>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    row: {
        alignItems: 'flex-start',
        paddingHorizontal: SPACING.sm,
        paddingVertical: SPACING.xs,
    },
    item: {
        alignItems: 'center',
        gap: SPACING.xs,
    },
    thumb: {
        height: THUMB_HEIGHT,
        borderRadius: RADIUS.sm,
        overflow: 'hidden',
        borderWidth: 2,
        borderColor: theme.border,
    },
    // The gilding marks the chosen one, as it marks the frame on the picture itself
    thumbSelected: {
        borderColor: theme.accent,
    },
    label: {
        ...common.smallText,
    },
    labelSelected: {
        color: theme.text,
        fontWeight: '600',
    },
});
