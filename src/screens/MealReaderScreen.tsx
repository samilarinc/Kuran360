import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, TextInput, Modal, Pressable, StyleSheet } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { SlidersHorizontal } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { FontSizeToggle } from '@msarinc/ui';
import { AppHeader } from '@/components/AppHeader';
import { LoadingView } from '@/components/LoadingView';
import { SelectBox, SelectBoxOption } from '@/components/SelectBox';
import { TranslationPickerModal, TranslationPickerOption } from '@/components/TranslationPickerModal';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useSettings } from '@/contexts/SettingsContext';
import { Verse as VerseType } from '@/types';
import { loadSurah } from '@/data/quranData';
import { getJuzForPage, getJuzStartPage, getVerseRangesForPage, TOTAL_JUZ, TOTAL_MUSHAF_PAGES } from '@/data/pageMapping';
import { getSurahNameByNumber } from '@/utils/surahName';
import { formatVerseNumber } from '@/utils/numerals';
import { SPACING } from '@/theme';
import { createStyles as createPageStyles } from './QuranPageScreen.styles';
import { createStyles } from './MealReaderScreen.styles';

const TOTAL_SURAHS = 114;
const MIN_FONT_SIZE = 14;
const MAX_FONT_SIZE = 32;
const FONT_SIZE_STEP = 2;

type Mode = 'page' | 'surah';
type Layout = 'verses' | 'flow';

interface Segment {
    surahNumber: number;
    isSurahStart: boolean;
    verses: VerseType[];
}

interface MealReaderScreenProps {
    navigation: any;
}

/** One translation on its own, read like a book: by mushaf page or a whole surah at a time */
export const MealReaderScreen: React.FC<MealReaderScreenProps> = ({ navigation }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const { settings, updateSettings, availableTranslations } = useSettings();
    const pageStyles = useThemedStyles(createPageStyles);
    const styles = useThemedStyles(createStyles);

    const mode: Mode = settings.mealReaderMode;
    const layout: Layout = settings.mealReaderLayout;
    const fontSize = settings.mealReaderFontSize;
    const { favoriteTranslation, selectedTranslations } = settings;
    const translation = availableTranslations.includes(settings.mealReaderTranslation)
        ? settings.mealReaderTranslation
        : favoriteTranslation;

    const position = mode === 'page' ? settings.mealReaderPage : settings.mealReaderSurah;
    const lastPosition = mode === 'page' ? TOTAL_MUSHAF_PAGES : TOTAL_SURAHS;

    const [segments, setSegments] = useState<Segment[]>([]);
    const [loading, setLoading] = useState(true);
    const [pageInput, setPageInput] = useState(String(settings.mealReaderPage));
    const [pickerVisible, setPickerVisible] = useState(false);
    const [settingsVisible, setSettingsVisible] = useState(false);
    const closeSettings = () => setSettingsVisible(false);
    const insets = useSafeAreaInsets();

    useEffect(() => {
        let cancelled = false;
        const load = async () => {
            setLoading(true);
            const ranges: [number, number, number][] = mode === 'page'
                ? getVerseRangesForPage(position)
                : [[position, 1, Number.MAX_SAFE_INTEGER]];
            const loaded: Segment[] = [];
            try {
                for (const [surahNumber, fromVerse, toVerse] of ranges) {
                    const surah = await loadSurah(surahNumber);
                    if (!surah) continue;
                    loaded.push({
                        surahNumber,
                        isSurahStart: fromVerse === 1,
                        verses: surah.verses.filter(v => v.number >= fromVerse && v.number <= toVerse),
                    });
                }
            } catch (error) {
                // Missing or broken data: show what loaded instead of the loader forever
                console.error('Error loading translation reader verses:', error);
            }
            if (!cancelled) {
                setSegments(loaded);
                setLoading(false);
            }
        };
        load();
        return () => {
            cancelled = true;
        };
    }, [mode, position]);

    useEffect(() => {
        setPageInput(String(settings.mealReaderPage));
    }, [settings.mealReaderPage]);

    const goTo = (target: number) => {
        const clamped = Math.min(Math.max(target, 1), lastPosition);
        updateSettings(mode === 'page' ? { mealReaderPage: clamped } : { mealReaderSurah: clamped });
    };

    const handlePageInputSubmit = () => {
        const parsed = parseInt(pageInput, 10);
        if (Number.isNaN(parsed)) setPageInput(String(settings.mealReaderPage));
        else goTo(parsed);
    };

    // The favorite and the translations chosen in the settings come first, each with a note saying why
    const translationOptions: TranslationPickerOption[] = useMemo(() => {
        const pinned = [favoriteTranslation, ...selectedTranslations.filter(name => name !== favoriteTranslation)]
            .filter(name => availableTranslations.includes(name));
        return [
            ...pinned.map(name => ({
                id: name,
                label: name,
                note: t(name === favoriteTranslation ? 'quranPageScreen.favoriteTranslationNote' : 'quranPageScreen.selectedTranslationNote'),
            })),
            ...availableTranslations.filter(name => !pinned.includes(name)).map(name => ({ id: name, label: name })),
        ];
    }, [availableTranslations, favoriteTranslation, selectedTranslations, t]);

    const juzOptions: SelectBoxOption<string>[] = useMemo(
        () => Array.from({ length: TOTAL_JUZ }, (_, i) => ({ value: String(i + 1), label: t('quranPageScreen.juz', { number: i + 1 }) })),
        [t],
    );
    const surahOptions: SelectBoxOption<string>[] = useMemo(
        () => Array.from({ length: TOTAL_SURAHS }, (_, i) => ({ value: String(i + 1), label: `${i + 1}. ${getSurahNameByNumber(t, i + 1)}` })),
        [t],
    );

    const title = segments.length > 0
        ? segments.map(seg => getSurahNameByNumber(t, seg.surahNumber)).join(' • ')
        : t('mealReader.title');

    const textStyle = [styles.text, { fontSize, lineHeight: Math.round(fontSize * 1.6) }];
    const verseText = (verse: VerseType) => verse.allTranslations?.[translation] || verse.translation;
    const verseNumber = (verse: VerseType) => formatVerseNumber(verse.number, settings.verseNumberStyle);

    const segmented = <T extends string>(options: { value: T; label: string }[], value: T, onChange: (v: T) => void) => (
        <View style={common.segmented} accessibilityRole="radiogroup">
            {options.map(option => {
                const selected = option.value === value;
                return (
                    <TouchableOpacity
                        key={option.value}
                        style={[common.segment, selected && common.segmentActive]}
                        onPress={() => onChange(option.value)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                    >
                        <Text style={[common.segmentText, selected && common.segmentTextActive]}>{option.label}</Text>
                        {selected && <View style={common.segmentGilding} />}
                    </TouchableOpacity>
                );
            })}
        </View>
    );

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={title}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
                fontSizeToggle={
                    <FontSizeToggle
                        onDecrease={() => updateSettings({ mealReaderFontSize: Math.max(MIN_FONT_SIZE, fontSize - FONT_SIZE_STEP) })}
                        onIncrease={() => updateSettings({ mealReaderFontSize: Math.min(MAX_FONT_SIZE, fontSize + FONT_SIZE_STEP) })}
                        disabledDecrease={fontSize <= MIN_FONT_SIZE}
                        disabledIncrease={fontSize >= MAX_FONT_SIZE}
                        labels={{
                            decrease: t('quranPageScreen.decreaseFontSize'),
                            increase: t('quranPageScreen.increaseFontSize'),
                        }}
                    />
                }
            />

            {loading ? (
                <LoadingView text={t('quranPageScreen.loading')} />
            ) : (
                // A new scroll view per page or surah, so each one opens at its top
                <ScrollView key={`${mode}-${position}`} contentContainerStyle={pageStyles.content} showsVerticalScrollIndicator={false}>
                    <View style={styles.column}>
                        {segments.map(segment => (
                            <View key={segment.surahNumber}>
                                {segment.isSurahStart && (
                                    <View style={pageStyles.surahHeader}>
                                        <Text style={styles.surahName}>{getSurahNameByNumber(t, segment.surahNumber)}</Text>
                                    </View>
                                )}
                                {layout === 'flow' ? (
                                    <Text style={textStyle}>
                                        {segment.verses.map(verse => (
                                            <React.Fragment key={verse.number}>
                                                <Text style={[styles.inlineNumber, { fontSize: Math.round(fontSize * 0.7) }]}>{verseNumber(verse)}</Text>
                                                {' '}{verseText(verse)}{' '}
                                            </React.Fragment>
                                        ))}
                                    </Text>
                                ) : (
                                    segment.verses.map(verse => (
                                        <Text key={verse.number} style={[textStyle, styles.verseParagraph]}>
                                            <Text style={styles.verseNumber}>{verseNumber(verse)}. </Text>
                                            {verseText(verse)}
                                        </Text>
                                    ))
                                )}
                            </View>
                        ))}
                    </View>
                </ScrollView>
            )}

            <View style={pageStyles.pagerBar}>
                <TouchableOpacity
                    style={[pageStyles.pagerButton, position <= 1 && common.disabled]}
                    disabled={position <= 1}
                    onPress={() => goTo(position - 1)}
                >
                    <Text style={common.textStrong}>{t('quranPageScreen.previousPage')}</Text>
                </TouchableOpacity>

                <View style={styles.pagerCenter}>
                    {mode === 'page' ? (
                        <TextInput
                            style={pageStyles.pageInput}
                            value={pageInput}
                            onChangeText={setPageInput}
                            onSubmitEditing={handlePageInputSubmit}
                            onBlur={handlePageInputSubmit}
                            keyboardType="number-pad"
                            placeholder={`1-${TOTAL_MUSHAF_PAGES}`}
                            placeholderTextColor={theme.textSecondary}
                        />
                    ) : (
                        <SelectBox
                            style={common.flex1}
                            options={surahOptions}
                            value={String(position)}
                            onChange={surah => goTo(Number(surah))}
                        />
                    )}
                    <TouchableOpacity
                        style={styles.settingsButton}
                        onPress={() => setSettingsVisible(true)}
                        accessibilityLabel={t('mealReader.settings')}
                    >
                        <SlidersHorizontal size={18} color={theme.text} />
                    </TouchableOpacity>
                </View>

                <TouchableOpacity
                    style={[pageStyles.pagerButton, position >= lastPosition && common.disabled]}
                    disabled={position >= lastPosition}
                    onPress={() => goTo(position + 1)}
                >
                    <Text style={common.textStrong}>{t('quranPageScreen.nextPage')}</Text>
                </TouchableOpacity>
            </View>

            <Modal visible={settingsVisible} animationType="slide" transparent onRequestClose={closeSettings}>
                <View style={common.sheetOverlay}>
                    <Pressable style={StyleSheet.absoluteFill} onPress={closeSettings} accessibilityLabel={t('audioBar.close')} />
                    <View style={[common.sheetContainer, { paddingBottom: SPACING.sm + insets.bottom }]}>
                        <View style={common.sheetHandle} />
                        <View style={common.pickerHeader}>
                            <Text style={common.pickerHeaderTitle}>{t('mealReader.settings')}</Text>
                            <TouchableOpacity onPress={closeSettings} style={common.pickerCloseButton} accessibilityLabel={t('audioBar.close')}>
                                <Text style={common.pickerCloseButtonText}>✕</Text>
                            </TouchableOpacity>
                        </View>
                        <View style={styles.sheetBody}>
                            <TouchableOpacity
                                style={pageStyles.mealButton}
                                onPress={() => {
                                    closeSettings();
                                    setPickerVisible(true);
                                }}
                            >
                                <Text style={common.textStrong} numberOfLines={1}>
                                    {t('quranPageScreen.translationLabel', { translation })}
                                </Text>
                            </TouchableOpacity>
                            {segmented<Mode>(
                                [{ value: 'page', label: t('mealReader.byPage') }, { value: 'surah', label: t('mealReader.bySurah') }],
                                mode,
                                value => updateSettings({ mealReaderMode: value }),
                            )}
                            {segmented<Layout>(
                                [{ value: 'verses', label: t('mealReader.byVerse') }, { value: 'flow', label: t('mealReader.flowing') }],
                                layout,
                                value => updateSettings({ mealReaderLayout: value }),
                            )}
                            {mode === 'page' && (
                                <SelectBox
                                    options={juzOptions}
                                    value={String(getJuzForPage(position))}
                                    onChange={juz => goTo(getJuzStartPage(Number(juz)))}
                                />
                            )}
                        </View>
                    </View>
                </View>
            </Modal>

            <TranslationPickerModal
                visible={pickerVisible}
                title={t('quranPageScreen.chooseTranslation')}
                options={translationOptions}
                selectedId={translation}
                onSelect={id => updateSettings({ mealReaderTranslation: id })}
                onClose={() => setPickerVisible(false)}
            />
        </SafeAreaView>
    );
};
