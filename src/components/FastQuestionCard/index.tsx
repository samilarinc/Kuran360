import React, { useCallback, useEffect, useState } from 'react';
import { AppState, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { UtensilsCrossed } from 'lucide-react-native';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { useSettings } from '@/contexts/SettingsContext';
import { findPrayerLocation } from '@/services/prayerTimes';
import { pendingFastQuestion, recordFastAnswer, subscribeFastLog } from '@/services/fastLog';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';

/** Checks again this often while the app is open, so the question appears once iftar comes */
const RECHECK_MS = 60_000;

/**
 * The daily fasting question on the main menu: after iftar on a fasting day (fasting mode, Ramadan, or the three
 * months while their calendar asks), "did you fast today?", until the next iftar about the day before. The answer
 * goes to the fasting log, the same one the three months' calendar and the kaza tracker read.
 */
export const FastQuestionCard: React.FC = () => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { settings } = useSettings();
    const locationId = settings.prayerLocation?.id;
    const [day, setDay] = useState<Date | null>(null);

    const check = useCallback(() => {
        pendingFastQuestion(findPrayerLocation(locationId)).then(setDay).catch(() => setDay(null));
    }, [locationId]);

    useEffect(() => {
        check();
        const timer = setInterval(check, RECHECK_MS);
        const appState = AppState.addEventListener('change', next => { if (next === 'active') check(); });
        // An answer given elsewhere (the three months' calendar, another card) settles it here too
        const unsubscribe = subscribeFastLog(check);
        return () => {
            clearInterval(timer);
            appState.remove();
            unsubscribe();
        };
    }, [check]);

    if (!day) return null;

    const isToday = day.toDateString() === new Date().toDateString();
    const answer = (fasted: boolean) => {
        setDay(null);
        // Not saved: ask again
        recordFastAnswer(day, fasted).catch(check);
    };

    return (
        <View style={styles.card}>
            <View style={styles.head}>
                <View style={styles.icon}>
                    <UtensilsCrossed size={18} color={theme.featuredIcon} />
                </View>
                <Text style={styles.question}>{t(isToday ? 'fastQuestion.today' : 'fastQuestion.yesterday')}</Text>
            </View>
            <View style={styles.actions}>
                <TouchableOpacity style={[common.button, common.buttonPrimary, styles.action]} onPress={() => answer(true)} accessibilityRole="button">
                    <Text style={common.buttonTextPrimary}>{t('prayerNotifications.texts.fasted')}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[common.button, common.buttonOutline, styles.action]} onPress={() => answer(false)} accessibilityRole="button">
                    <Text style={common.buttonTextOutline}>{t('prayerNotifications.texts.notFasted')}</Text>
                </TouchableOpacity>
            </View>
        </View>
    );
};

const createStyles = (theme: Theme, _common: CommonStyles) => StyleSheet.create({
    // The three months card's paper with a gilded edge: the season's family, one step quieter than the surah card
    card: {
        gap: SPACING.md,
        padding: SPACING.md,
        marginBottom: SPACING.lg,
        borderRadius: RADIUS.lg,
        backgroundColor: theme.cardBackground,
        borderWidth: 1,
        borderColor: theme.featuredIcon + '80',
    },
    head: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.md,
    },
    icon: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.featured,
    },
    question: {
        flex: 1,
        fontSize: FONT_SIZES.medium,
        fontWeight: '700',
        color: theme.text,
    },
    actions: {
        flexDirection: 'row',
        gap: SPACING.sm,
    },
    action: {
        flex: 1,
        paddingVertical: SPACING.sm,
    },
});
