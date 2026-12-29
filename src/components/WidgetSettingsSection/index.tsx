import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { SurahVersePickerModal } from '@/components/SurahVersePickerModal';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { getSurahNameByNumber } from '@/utils/surahName';
import { Theme, SPACING } from '@/theme';
import { isLeafWidgetSupported } from '@/services/widgets';
import { WidgetLeafStyle, WidgetVerseMode } from '@/types';

const MODES: WidgetVerseMode[] = ['prayer', 'tap', 'fixed'];
const LEAF_STYLES: WidgetLeafStyle[] = ['classic', 'gilded'];

/**
 * Settings of the home screen widgets: the calendar leaf's look and how it changes; how the verse widgets'
 * verse changes, and the verse to show when it is fixed.
 */
export const WidgetSettingsSection: React.FC = () => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { settings, updateSettings } = useSettings();
    const [pickerVisible, setPickerVisible] = useState(false);
    const fixed = settings.widgetFixedVerse;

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
                    <Text style={common.textStrong}>{t('widgets.leaf.title')}</Text>
                    {LEAF_STYLES.map(style => option(t(`widgets.leaf.styles.${style}`), settings.widgetLeafStyle === style, () => updateSettings({ widgetLeafStyle: style })))}
                    <Text style={[common.textStrong, styles.leafChange]}>{t('widgets.leaf.changeTitle')}</Text>
                    {option(t('widgets.leaf.atMidnight'), !settings.widgetLeafTearByHand, () => updateSettings({ widgetLeafTearByHand: false }))}
                    {option(t('widgets.leaf.byHand'), settings.widgetLeafTearByHand, () => updateSettings({ widgetLeafTearByHand: true }))}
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
        leafChange: {
            marginTop: SPACING.md,
        },
        fixedRow: {
            marginTop: SPACING.sm,
        },
    });
};
