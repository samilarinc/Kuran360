import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { FONT_SIZES, SPACING, Theme, RADIUS } from '@/theme';
import { ONGOING_NOTIFICATION_STYLES, OngoingNotificationStyle, PRAYER_KEYS } from '@/services/prayerTimes';

/** Sample times for the previews: güneş has passed, the countdown runs to öğle. */
const SAMPLE_TIMES = ['06:32', '08:03', '12:58', '15:22', '17:43', '19:09'];
const SAMPLE_NEXT = 2;
const SAMPLE_COUNTDOWN = '49:33';

interface OngoingStylePickerProps {
    value: OngoingNotificationStyle;
    location: string;
    onChange: (style: OngoingNotificationStyle) => void;
}

/**
 * The ongoing notification's looks, each with a small drawing of it in the app's colors (the real one is
 * drawn by PrayerNotifier.kt). Styles that expand are shown expanded, "simple with times" collapsed.
 */
export const OngoingStylePicker: React.FC<OngoingStylePickerProps> = ({ value, location, onChange }) => {
    const { t } = useTranslation();
    const { common } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <View style={styles.list}>
            {ONGOING_NOTIFICATION_STYLES.map(style => {
                const isSelected = style === value;
                return (
                    <TouchableOpacity
                        key={style}
                        style={[common.pickerOption, isSelected && common.pickerOptionSelected]}
                        onPress={() => onChange(style)}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: isSelected }}
                    >
                        <View style={[common.row, common.gapSm]}>
                            <View style={[common.pickerRadio, isSelected && common.pickerRadioSelected]}>
                                {isSelected && <View style={common.pickerRadioDot} />}
                            </View>
                            <Text style={[common.textStrong, common.flex1, isSelected && common.textAccent]}>
                                {t(`prayerNotifications.styles.${style}.name`)}
                            </Text>
                        </View>
                        <Text style={[common.smallText, common.pickerRadioIndented]}>
                            {t(`prayerNotifications.styles.${style}.description`)}
                        </Text>
                        <View style={common.pickerRadioIndented}>
                            <StylePreview style={style} location={location} />
                        </View>
                    </TouchableOpacity>
                );
            })}
        </View>
    );
};

const StylePreview: React.FC<{ style: OngoingNotificationStyle; location: string }> = ({ style, location }) => {
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const expanded = style !== 'line' && style !== 'simpleTimes';
    const showTimes = style !== 'line';

    return (
        <View style={styles.preview} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <View style={styles.headerRow}>
                <Text style={styles.label}>{t(`prayerNotifications.untilShort.${PRAYER_KEYS[SAMPLE_NEXT]}`)}</Text>
                <Text style={[styles.countdown, style === 'gold' && styles.gilded]}>{SAMPLE_COUNTDOWN}</Text>
                {style !== 'line' && <Text style={styles.location} numberOfLines={1}>{location}</Text>}
            </View>
            {style === 'classic' && <View style={styles.rule} />}
            {showTimes && (
                <View style={styles.timesRow}>
                    {PRAYER_KEYS.map((key, i) => {
                        const isNext = i === SAMPLE_NEXT;
                        const past = i < SAMPLE_NEXT - 1;
                        const cell = isNext && expanded && (style === 'classic' ? styles.cellFramed : style === 'gold' ? styles.cellFilled : null);
                        const tint = isNext
                            ? style === 'gold' && expanded ? styles.onGilding : style === 'classic' && expanded ? null : styles.next
                            : past ? styles.past : null;
                        return (
                            <View key={key} style={[styles.cell, cell]}>
                                {expanded && (
                                    <Text style={[styles.cellLabel, tint]} numberOfLines={1}>
                                        {t(`prayerTimesScreen.prayers.${key}`)}
                                    </Text>
                                )}
                                <Text style={[styles.cellTime, tint]}>{SAMPLE_TIMES[i]}</Text>
                            </View>
                        );
                    })}
                </View>
            )}
            {expanded && <Text style={styles.date}>{t('prayerNotifications.previewHijri')}</Text>}
        </View>
    );
};

/** A small drawing of a notification in the shade: a rounded panel with the notification's own type scale. */
const createStyles = (theme: Theme) => StyleSheet.create({
    list: {
        padding: SPACING.sm,
    },
    preview: {
        marginTop: SPACING.sm,
        paddingVertical: SPACING.sm,
        paddingHorizontal: SPACING.sm + 4,
        borderRadius: RADIUS.md,
        backgroundColor: theme.cardBackground,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.border,
    },
    headerRow: {
        flexDirection: 'row',
        alignItems: 'baseline',
        gap: 6,
    },
    label: {
        fontSize: FONT_SIZES.small,
        color: theme.text,
    },
    countdown: {
        fontSize: FONT_SIZES.small + 2,
        fontWeight: '600',
        color: theme.primary,
        fontVariant: ['tabular-nums'],
    },
    gilded: {
        color: theme.accent,
    },
    location: {
        flex: 1,
        textAlign: 'right',
        fontSize: FONT_SIZES.small - 2,
        color: theme.textSecondary,
    },
    rule: {
        height: StyleSheet.hairlineWidth * 2,
        marginTop: 6,
        backgroundColor: theme.accent,
        opacity: 0.6,
    },
    timesRow: {
        flexDirection: 'row',
        marginTop: 4,
    },
    cell: {
        flex: 1,
        alignItems: 'center',
        paddingVertical: 3,
        borderRadius: RADIUS.sm,
    },
    cellFramed: {
        borderWidth: 1,
        borderColor: theme.accent,
        backgroundColor: theme.accent + '1F',
    },
    cellFilled: {
        backgroundColor: theme.accent,
    },
    cellLabel: {
        fontSize: FONT_SIZES.small - 3,
        color: theme.textSecondary,
    },
    cellTime: {
        fontSize: FONT_SIZES.small - 2,
        fontWeight: '600',
        color: theme.text,
        fontVariant: ['tabular-nums'],
    },
    next: {
        color: theme.primary,
    },
    onGilding: {
        color: theme.background,
    },
    past: {
        opacity: 0.45,
    },
    date: {
        marginTop: 1,
        textAlign: 'right',
        fontSize: FONT_SIZES.small - 3,
        color: theme.textSecondary,
    },
});
