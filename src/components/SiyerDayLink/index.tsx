import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { ChevronRight, History } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';
import { siyerEventsOn } from '@/data/siyer';
import { SPACING } from '@/theme';
import { screenLinkProps } from '@/navigation/webLinks';

interface SiyerDayLinkProps {
    hijriMonth: number;
    hijriDay: number;
    onOpen: (eventId: string) => void;
}

/** The Prophet's life events that fell on this Hijri day, each opening the Siyer timeline at it; nothing when none */
export const SiyerDayLink: React.FC<SiyerDayLinkProps> = ({ hijriMonth, hijriDay, onOpen }) => {
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const events = siyerEventsOn(hijriMonth, hijriDay);
    if (events.length === 0) return null;
    const lang = i18n.language === 'en' ? 'en' : 'tr';

    return (
        <View style={[common.sectionCardCompact, styles.card]}>
            <Text style={[common.sectionLabel, common.mbXs]}>{t('siyer.onThisDay')}</Text>
            {events.map(event => (
                <TouchableOpacity key={event.id} style={styles.row} onPress={() => onOpen(event.id)} {...screenLinkProps} accessibilityRole="button">
                    <History size={16} color={theme.accent} />
                    <Text style={[common.textStrong, common.flex1]}>{`${event.title[lang]} · ${event.year ?? ''}`}</Text>
                    <ChevronRight size={16} color={theme.textSecondary} />
                </TouchableOpacity>
            ))}
        </View>
    );
};

const styles = StyleSheet.create({
    card: { marginTop: SPACING.md },
    row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingVertical: SPACING.xs },
});
