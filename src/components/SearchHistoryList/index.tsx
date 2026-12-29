import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { SPACING, Theme, TOUCH } from '@/theme';

interface SearchHistoryListProps {
    history: string[];
    onSelect: (query: string) => void;
    onClear: () => void;
}

/** The last searches, one per line */
export const SearchHistoryList: React.FC<SearchHistoryListProps> = ({ history, onSelect, onClear }) => {
    const { common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);

    if (history.length === 0) return null;

    return (
        <View style={styles.list}>
            <View style={common.rowBetween}>
                <Text style={common.textStrong} accessibilityRole="header">{t('searchScreen.history.title')}</Text>
                <TouchableOpacity style={styles.clear} onPress={onClear} accessibilityRole="button">
                    <Text style={styles.clearText}>{t('searchScreen.history.clear')}</Text>
                </TouchableOpacity>
            </View>
            {history.map(query => (
                <TouchableOpacity key={query} style={styles.row} onPress={() => onSelect(query)} activeOpacity={0.6} accessibilityRole="button">
                    <Text style={common.mealText} numberOfLines={1}>{query}</Text>
                </TouchableOpacity>
            ))}
        </View>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    list: { marginTop: SPACING.sm },
    clear: { minHeight: TOUCH.min, justifyContent: 'center' },
    clearText: { fontSize: 14, fontWeight: '500', color: theme.iconPrimary },
    row: {
        minHeight: TOUCH.min,
        justifyContent: 'center',
        borderBottomWidth: 1,
        borderBottomColor: theme.border,
    },
});
