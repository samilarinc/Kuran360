import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Star } from 'lucide-react-native';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { AppButton } from '@/components/AppButton';
import { RadioListRow, RadioListLabel } from '@/components/RadioListRow';
import { RowIconButton } from '@/components/RowIconButton';
import { ACTION_WIDTH } from '@/components/DownloadItem';
import { SPACING, Theme } from '@/theme';

interface TranslationsSectionProps {
    translations: string[];
    selectedTranslations: string[];
    favoriteTranslation: string;
    onToggleTranslation: (name: string) => void;
    onToggleFavorite: (name: string) => void;
    onSelectAll: () => void;
    onSelectDefault: () => void;
    /** A short line under a translation's name, e.g. the download size of one that is fetched when first chosen */
    notes?: Record<string, string>;
}

/**
 * Translation choice in settings: the count chosen with the select all / default shortcuts, then a checkbox row per
 * translation; a chosen one gets a star to make it the favorite.
 */
export const TranslationsSection: React.FC<TranslationsSectionProps> = ({
    translations,
    selectedTranslations,
    favoriteTranslation,
    onToggleTranslation,
    onToggleFavorite,
    onSelectAll,
    onSelectDefault,
    notes,
}) => {
    const { t } = useTranslation();
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <View>
            <View style={styles.header}>
                <View style={styles.headerLabel}>
                    <RadioListLabel>{t('settingsScreen.translations.selectedCount', { count: selectedTranslations.length })}</RadioListLabel>
                </View>
                <AppButton variant="ghost" size="small" title={t('settingsScreen.translations.selectAll')} onPress={onSelectAll} />
                <AppButton variant="ghost" size="small" title={t('settingsScreen.translations.selectDefault')} onPress={onSelectDefault} />
            </View>
            {translations.map(translation => {
                const selected = selectedTranslations.includes(translation);
                const favorite = favoriteTranslation === translation;
                return (
                    <RadioListRow
                        key={translation}
                        checkbox
                        title={translation}
                        note={notes?.[translation]}
                        selected={selected}
                        onPress={() => onToggleTranslation(translation)}
                        action={
                            selected ? (
                                <RowIconButton
                                    icon={Star}
                                    color={favorite ? theme.accent : theme.secondary}
                                    filled={favorite}
                                    onPress={() => onToggleFavorite(translation)}
                                    accessibilityLabel={t('settingsScreen.translations.favorite')}
                                />
                            ) : (
                                // Keeps the names from shifting when the star comes and goes
                                <View style={styles.actionSpace} />
                            )
                        }
                    />
                );
            })}
        </View>
    );
};

const createStyles = (_theme: Theme, _common: CommonStyles) =>
    StyleSheet.create({
        header: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingRight: SPACING.sm,
            paddingTop: SPACING.xs,
        },
        headerLabel: {
            flex: 1,
        },
        actionSpace: {
            width: ACTION_WIDTH,
        },
    });
