import React, { useMemo } from 'react';
import { Alert, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { EyeOff, History } from 'lucide-react-native';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme } from '@/contexts/ThemeContext';
import { SIYER_EVENTS, siyerEventsOn, type SiyerEvent } from '@/data/siyer';
import { g2jd, jd2h } from '@/utils/hijriCalendar';
import { useToday } from '@/hooks/useToday';
import { linkMenuProps, webSelectable } from '@/navigation/webLinks';
import { SPACING } from '@/theme';

/** Days since the epoch in local time, so the pick changes at local midnight */
const localDayNumber = (date: Date) => Math.floor((date.getTime() - date.getTimezoneOffset() * 60_000) / 86_400_000);

/** Today's event: one that fell on today's Hijri day, otherwise the next one in the timeline's order, a new one each day */
export const pickDailySiyer = (date: Date = new Date()): SiyerEvent => {
    const [, m, d] = jd2h(g2jd(date.getFullYear(), date.getMonth() + 1, date.getDate()));
    const onThisDay = siyerEventsOn(m, d);
    if (onThisDay.length > 0) return onThisDay[0];
    return SIYER_EVENTS[localDayNumber(date) % SIYER_EVENTS.length];
};

interface DailySiyerCardProps {
    onOpen: (eventId: string) => void;
}

/** The main menu's daily Seerah card: a title, when and where, and the start of its text; opens the Siyer page at it. Its button or a long press offers to hide it */
export const DailySiyerCard: React.FC<DailySiyerCardProps> = ({ onOpen }) => {
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const lang = i18n.language === 'en' ? 'en' : 'tr';
    const { settings, updateSettings } = useSettings();
    const today = useToday();
    const event = useMemo(() => pickDailySiyer(today), [today]);
    const year = event.year ? (event.approx ? t('siyer.approx', { year: event.year }) : event.year) : null;
    const meta = [year, event.place[lang]].filter(Boolean).join(' · ');

    if (settings.hideDailySiyer) return null;

    const askHide = () => Alert.alert(t('siyer.daily'), t('siyer.hideMessage'), [
        { text: t('shortcuts.cancel'), style: 'cancel' },
        { text: t('siyer.hide'), onPress: () => updateSettings({ hideDailySiyer: true }) },
    ]);

    return (
        <TouchableOpacity
            style={[common.sectionCardCompact, styles.card]}
            onPress={() => onOpen(event.id)}
            onLongPress={Platform.OS === 'web' ? undefined : askHide}
            activeOpacity={0.85}
            accessibilityRole="button"
            {...linkMenuProps('hide:dailySiyer')}
        >
            <View style={styles.head}>
                <History size={16} color={theme.accent} />
                <Text style={[common.sectionLabel, common.flex1]}>{t('siyer.daily')}</Text>
                <TouchableOpacity onPress={askHide} style={styles.hide} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('siyer.hideFromMenu')}>
                    <EyeOff size={16} color={theme.textSecondary} />
                </TouchableOpacity>
            </View>
            <Text style={[common.textStrong, webSelectable]}>{event.title[lang]}</Text>
            {meta ? <Text style={[common.smallText, webSelectable]}>{meta}</Text> : null}
            <Text style={[common.text, styles.body, webSelectable]} numberOfLines={3}>{event.body[lang]}</Text>
        </TouchableOpacity>
    );
};

const styles = StyleSheet.create({
    card: { marginBottom: SPACING.lg, gap: SPACING.xs },
    head: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
    // A comfortable touch target without making the row taller
    hide: { padding: SPACING.sm, margin: -SPACING.sm },
    // The line height keeps the dot of an İ in the next, hidden line from showing under the last one
    body: { marginTop: SPACING.xs, lineHeight: 24 },
});
