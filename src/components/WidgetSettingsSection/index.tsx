import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { SurahVersePickerModal } from '@/components/SurahVersePickerModal';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { getSurahNameByNumber } from '@/utils/surahName';
import { Theme, SPACING } from '@/theme';
import { chosenDesign, designName, isLeafWidgetSupported, loadWidgetCatalog, WidgetCatalog } from '@/services/widgetCatalog';
import { WidgetVerseMode } from '@/types';

const MODES: WidgetVerseMode[] = ['prayer', 'tap', 'fixed'];

/**
 * Settings of the home screen widgets: the calendar leaf's look and how it changes; how the verse widgets'
 * verse changes, and the verse to show when it is fixed.
 */
export const WidgetSettingsSection: React.FC = () => {
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { settings, updateSettings } = useSettings();
    const [pickerVisible, setPickerVisible] = useState(false);
    const fixed = settings.widgetFixedVerse;
    const [catalog, setCatalog] = useState<WidgetCatalog | null>(null);

    useEffect(() => {
        if (isLeafWidgetSupported()) void loadWidgetCatalog().then(setCatalog);
    }, []);

    const option = (title: string, selected: boolean, onPress: () => void) => (
        <TouchableOpacity
            key={title}
            style={[common.pickerOption, common.rowBetween, common.gapSm, selected && common.pickerOptionSelected]}
            onPress={onPress}
        >
            <Text style={[common.textStrong, common.flex1]}>{title}</Text>
            {selected && <Check size={18} color={theme.primary} />}
        </TouchableOpacity>
    );

    return (
        <View style={styles.container}>
            {isLeafWidgetSupported() && (
                <View style={styles.leaf}>
                    {catalog && (
                        <View style={styles.group}>
                            <Text style={common.textStrong}>{t('widgets.leaf.title')}</Text>
                            {catalog.styles.map(style => option(
                                designName(style, i18n.language),
                                style === chosenDesign(catalog.styles, settings.widgetLeafStyle),
                                () => updateSettings({ widgetLeafStyle: style.id }),
                            ))}
                        </View>
                    )}
                    <Text style={common.textStrong}>{t('widgets.leaf.changeTitle')}</Text>
                    {option(t('widgets.leaf.atMidnight'), !settings.widgetLeafTearByHand, () => updateSettings({ widgetLeafTearByHand: false }))}
                    {option(t('widgets.leaf.byHand'), settings.widgetLeafTearByHand, () => updateSettings({ widgetLeafTearByHand: true }))}
                    {catalog && catalog.cards.length > 1 && (
                        <View style={styles.card}>
                            <Text style={common.textStrong}>{t('widgets.cardTitle')}</Text>
                            {catalog.cards.map(card => option(
                                designName(card, i18n.language),
                                card === chosenDesign(catalog.cards, settings.widgetCard),
                                () => updateSettings({ widgetCard: card.id }),
                            ))}
                        </View>
                    )}
                </View>
            )}

            <Text style={common.textStrong}>{t('widgets.verseTitle')}</Text>

            {MODES.map(mode => option(t(`widgets.modes.${mode}.title`), settings.widgetVerseMode === mode, () => updateSettings({ widgetVerseMode: mode })))}

            {settings.widgetVerseMode === 'fixed' && (
                <View style={[common.rowBetween, common.gapSm, styles.fixedRow]}>
                    <Text style={[common.textStrong, common.flex1]}>
                        {t('widgets.verseRef', { surah: getSurahNameByNumber(t, fixed.surah), verse: fixed.verse })}
                    </Text>
                    <AppButton title={t('widgets.changeVerse')} variant="outline" size="small" onPress={() => setPickerVisible(true)} />
                </View>
            )}

            <SurahVersePickerModal
                visible={pickerVisible}
                singleOnly
                title={t('widgets.pickerTitle')}
                confirmTitle={t('widgets.pickerConfirm')}
                confirmIcon={<Check size={16} color={theme.headerText} />}
                selection={{ surahNumber: fixed.surah, scope: 'single', fromVerse: fixed.verse, toVerse: fixed.verse }}
                onSelect={selection => updateSettings({ widgetFixedVerse: { surah: selection.surahNumber, verse: selection.fromVerse } })}
                onClose={() => setPickerVisible(false)}
            />
        </View>
    );
};

const createStyles = (_theme: Theme, _common: CommonStyles) => {
    return StyleSheet.create({
        container: {
            paddingHorizontal: SPACING.md,
            paddingVertical: SPACING.sm,
        },
        leaf: {
            marginBottom: SPACING.lg,
        },
        group: {
            marginBottom: SPACING.md,
        },
        card: {
            marginTop: SPACING.md,
        },
        fixedRow: {
            marginTop: SPACING.sm,
        },
    });
};
