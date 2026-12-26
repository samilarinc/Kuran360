import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Trash2 } from 'lucide-react-native';
import { useTheme } from '@/contexts/ThemeContext';
import type { FinishedUmrah } from '@/services/umrahProgress';
import { SPACING } from '@/theme';

interface UmrahHistoryProps {
    umrahs: FinishedUmrah[];
    onRemove: (finishedAt: number) => void;
}

const TIME = { hour: '2-digit', minute: '2-digit' } as const;

/** The finished umrahs with their dates, newest first */
export const UmrahHistory: React.FC<UmrahHistoryProps> = ({ umrahs, onRemove }) => {
    const { theme, common } = useTheme();
    const { t, i18n } = useTranslation();
    if (umrahs.length === 0) return null;

    const span = ({ startedAt, finishedAt }: FinishedUmrah) => {
        const end = new Date(finishedAt);
        if (!startedAt) return end.toLocaleTimeString(i18n.language, TIME);
        const start = new Date(startedAt);
        if (start.toDateString() === end.toDateString()) {
            return `${start.toLocaleTimeString(i18n.language, TIME)} – ${end.toLocaleTimeString(i18n.language, TIME)}`;
        }
        const withDay = { day: 'numeric', month: 'long', ...TIME } as const;
        return `${start.toLocaleString(i18n.language, withDay)} – ${end.toLocaleString(i18n.language, withDay)}`;
    };

    return (
        <View style={common.mbLg}>
            <Text style={common.groupLabel}>{t('umrahProgressScreen.ihram.historyTitle')}</Text>
            <View style={common.groupCard}>
                {umrahs.map((umrah, i) => (
                    <View key={umrah.finishedAt} style={[common.listRow, styles.row, i > 0 && common.listRowDivider]}>
                        <View style={common.flex1}>
                            <Text style={common.textStrong}>
                                {new Date(umrah.finishedAt).toLocaleDateString(i18n.language, { day: 'numeric', month: 'long', year: 'numeric' })}
                            </Text>
                            <Text style={common.smallText}>{span(umrah)}</Text>
                        </View>
                        <TouchableOpacity
                            style={styles.remove}
                            onPress={() => onRemove(umrah.finishedAt)}
                            accessibilityRole="button"
                            accessibilityLabel={t('umrahProgressScreen.ihram.remove')}
                        >
                            <Trash2 size={20} color={theme.textSecondary} />
                        </TouchableOpacity>
                    </View>
                ))}
            </View>
        </View>
    );
};

const styles = StyleSheet.create({
    row: { paddingRight: SPACING.xs },
    remove: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
});
