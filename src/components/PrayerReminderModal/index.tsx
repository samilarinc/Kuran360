import React from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Check, X } from 'lucide-react-native';
import { TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import type { EndingPrayer } from '@/services/prayerReminder';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';

interface PrayerReminderModalProps {
    prayer: EndingPrayer | null;
    onPrayed: () => void;
    onClose: () => void;
}

const clock = (time: Date) => `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`;

/** The prayer running out: its time as a line from beginning to end with now on it, and the one answer */
export const PrayerReminderModal: React.FC<PrayerReminderModalProps> = ({ prayer, onPrayed, onClose }) => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    if (!prayer) return null;

    const passed = `${prayer.passed * 100}%` as const;
    return (
        <Modal visible transparent animationType="fade" onRequestClose={onClose}>
            <View style={common.modalOverlay}>
                <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
                <View style={styles.card} accessibilityViewIsModal>
                    <TouchableOpacity style={styles.close} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common.close')}>
                        <X size={20} color={theme.featuredMuted} />
                    </TouchableOpacity>
                    <Text style={styles.name} accessibilityRole="header">{t(`prayerNotifications.kazaLabels.${prayer.key}`)}</Text>
                    <Text style={styles.left}>{t('floatingButton.timeLeft', { count: prayer.minutes })}</Text>

                    <View style={styles.line}>
                        <View style={[styles.passed, { width: passed }]} />
                        <View style={[styles.now, { left: passed }]} />
                    </View>
                    <View style={styles.ends}>
                        <Text style={styles.time}>{clock(prayer.startsAt)}</Text>
                        <Text style={styles.time}>{clock(prayer.endsAt)}</Text>
                    </View>

                    <TouchableOpacity style={styles.answer} onPress={onPrayed} activeOpacity={0.8} accessibilityRole="button">
                        <Check size={20} color={theme.featured} strokeWidth={2.5} />
                        <Text style={styles.answerText}>{t('prayerNotifications.texts.prayed')}</Text>
                    </TouchableOpacity>
                </View>
            </View>
        </Modal>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    // The floating button it opens from, grown: the same green binding and gilded edge
    card: {
        width: '100%',
        maxWidth: 340,
        padding: SPACING.lg,
        borderRadius: RADIUS.lg,
        backgroundColor: theme.featured,
        borderWidth: 1,
        borderColor: theme.featuredIcon + '80',
    },
    close: {
        position: 'absolute',
        top: SPACING.xs,
        right: SPACING.xs,
        width: 44,
        height: 44,
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1,
    },
    name: {
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: 30,
        lineHeight: 40,
        textAlign: 'center',
        color: theme.featuredText,
    },
    left: {
        fontSize: FONT_SIZES.medium,
        textAlign: 'center',
        color: theme.featuredMuted,
    },
    line: {
        height: 2,
        marginTop: SPACING.xl,
        borderRadius: 1,
        backgroundColor: theme.featuredMuted + '55',
    },
    passed: {
        height: '100%',
        borderRadius: 1,
        backgroundColor: theme.featuredIcon,
    },
    now: {
        position: 'absolute',
        top: -5,
        width: 12,
        height: 12,
        marginLeft: -6,
        borderRadius: 6,
        borderWidth: 2,
        borderColor: theme.featured,
        backgroundColor: theme.featuredText,
    },
    ends: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginTop: SPACING.sm,
    },
    time: {
        fontSize: FONT_SIZES.small + 1,
        color: theme.featuredMuted,
        fontVariant: ['tabular-nums'],
    },
    answer: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: SPACING.sm,
        minHeight: 50,
        marginTop: SPACING.lg,
        borderRadius: RADIUS.md,
        backgroundColor: theme.featuredIcon,
    },
    answerText: {
        fontSize: FONT_SIZES.medium + 1,
        fontWeight: '600',
        color: theme.featured,
    },
});
