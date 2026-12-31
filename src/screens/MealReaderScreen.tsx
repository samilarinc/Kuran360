import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, Pressable, StyleSheet, Platform } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { FontSizeToggle } from '@msarinc/ui';
import { AppHeader } from '@/components/AppHeader';
import { LoadingView } from '@/components/LoadingView';
import { MushafPager } from '@/components/MushafPager';
import { SurahBand } from '@/components/SurahBand';
import { useVerseContextMenu } from '@/components/VerseContextMenu';
import { TranslationPickerModal, TranslationPickerOption } from '@/components/TranslationPickerModal';
import { READING_FONT_SIZE } from '@/constants/fonts';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useReadAloud } from '@/hooks/useReadAloud';
import { translationLanguage } from '@/utils/speechText';
import { Verse as VerseType } from '@/types';
import { loadSurah } from '@/data/quranData';
import { useDataAvailability } from '@/contexts/DataAvailabilityContext';
import { QuranDataRequired } from '@/components/QuranDataRequired';
import { getVerseRangesForPage, TOTAL_MUSHAF_PAGES } from '@/data/pageMapping';
import { getSurahNameByNumber } from '@/utils/surahName';
import { formatVerseNumber } from '@/utils/numerals';
import { SPACING } from '@/theme';
import { createStyles as createPageStyles } from './QuranPageScreen.styles';
import { createStyles } from './MealReaderScreen.styles';
import { SlidingModal } from '@/components/SlidingModal';
import { guideTarget } from '@/services/guide';

const TOTAL_SURAHS = 114;

type Mode = 'page' | 'surah';
type Layout = 'verses' | 'flow';

interface Segment {
    surahNumber: number;
    isSurahStart: boolean;
    verses: VerseType[];
}

const verseKey = (surahNumber: number, verseNumber: number) => `meal-verse-${surahNumber}-${verseNumber}`;

interface MealReaderScreenProps {
    navigation: any;
}

/** One translation on its own, read like a book: by mushaf page or a whole surah at a time */
export const MealReaderScreen: React.FC<MealReaderScreenProps> = ({ navigation }) => {
    const { common } = useTheme();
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

    const [jumpVisible, setJumpVisible] = useState(false);
    const [segments, setSegments] = useState<Segment[]>([]);
    const [loading, setLoading] = useState(true);
    // Which page or surah `segments` hold, e.g. "page-12"
    const [loadedFor, setLoadedFor] = useState('');
    const [pickerVisible, setPickerVisible] = useState(false);
    const [settingsVisible, setSettingsVisible] = useState(false);
    const closeSettings = () => setSettingsVisible(false);
    const insets = useSafeAreaInsets();
    const { isDataAvailable } = useDataAvailability();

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
                setLoadedFor(`${mode}-${position}`);
                setLoading(false);
            }
        };
        void load();
        return () => {
            cancelled = true;
        };
    }, [mode, position, isDataAvailable]);

    // Reading the translation aloud, verse by verse; at the end of a page or surah it goes on with the next one
    const readAloud = useReadAloud();
    // The page or surah the reading goes on with once it is loaded, e.g. "page-13"
    const [continueAt, setContinueAt] = useState<string | null>(null);
    const continueReading = continueAt !== null;
    const spokenVerses = useMemo(
        () => segments.flatMap(segment => segment.verses.map(verse => ({ surahNumber: segment.surahNumber, verse }))),
        [segments],
    );
    const speakingKey = readAloud.activeIndex !== null && spokenVerses[readAloud.activeIndex]
        ? verseKey(spokenVerses[readAloud.activeIndex].surahNumber, spokenVerses[readAloud.activeIndex].verse.number)
        : null;

    const startReading = () => {
        readAloud.start(
            spokenVerses.map(({ verse }) => verse.allTranslations?.[translation] || verse.translation || ''),
            translationLanguage(translation),
            () => {
                if (position < lastPosition) {
                    setContinueAt(`${mode}-${position + 1}`);
                    updateSettings(mode === 'page' ? { mealReaderPage: position + 1 } : { mealReaderSurah: position + 1 });
                }
            },
        );
    };

    useEffect(() => {
        if (!continueAt || loading || loadedFor !== continueAt) return;
        setContinueAt(null);
        startReading();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [continueAt, loading, loadedFor]);

    // The verse being read stays in view (reading aloud is web only, where the ids are element ids)
    useEffect(() => {
        if (!speakingKey || Platform.OS !== 'web') return;
        (globalThis as any).document?.getElementById(speakingKey)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, [speakingKey]);

    const toggleReading = () => {
        if (readAloud.speaking || continueReading) {
            setContinueAt(null);
            readAloud.stop();
        } else {
            startReading();
        }
    };

    // Another translation or a page turned by hand stops the reading
    useEffect(() => {
        if (continueAt === `${mode}-${position}`) return;
        setContinueAt(null);
        readAloud.stop();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [translation, mode, position]);

    const goTo = (target: number) => {
        const clamped = Math.min(Math.max(target, 1), lastPosition);
        updateSettings(mode === 'page' ? { mealReaderPage: clamped } : { mealReaderSurah: clamped });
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

    // Web: a right click on a verse offers its actions (the reader doesn't recite, so no play)
    const verseMenu = useVerseContextMenu({ navigation, translation });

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

    if (!isDataAvailable) return <QuranDataRequired navigation={navigation} />;

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={title}
                onTitlePress={() => setJumpVisible(true)}
                titleAccessibilityLabel={`${title}. ${t('quranPageScreen.goToSurah')}`}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
                fontSizeToggle={
                    <FontSizeToggle
                        onDecrease={() => updateSettings({ mealReaderFontSize: Math.max(READING_FONT_SIZE.min, fontSize - READING_FONT_SIZE.step) })}
                        onIncrease={() => updateSettings({ mealReaderFontSize: Math.min(READING_FONT_SIZE.max, fontSize + READING_FONT_SIZE.step) })}
                        disabledDecrease={fontSize <= READING_FONT_SIZE.min}
                        disabledIncrease={fontSize >= READING_FONT_SIZE.max}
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
                                    <SurahBand surahNumber={segment.surahNumber} />
                                )}
                                {layout === 'flow' ? (
                                    <Text style={textStyle}>
                                        {segment.verses.map(verse => (
                                            <Text
                                                key={verse.number}
                                                nativeID={verseKey(segment.surahNumber, verse.number)}
                                                style={speakingKey === verseKey(segment.surahNumber, verse.number) && pageStyles.playingVerse}
                                                {...verseMenu.bind(verse)}
                                            >
                                                <Text style={[styles.inlineNumber, { fontSize: Math.round(fontSize * 0.7) }]}>{verseNumber(verse)}</Text>
                                                {' '}{verseText(verse)}{' '}
                                            </Text>
                                        ))}
                                    </Text>
                                ) : (
                                    segment.verses.map(verse => (
                                        <Text
                                            key={verse.number}
                                            nativeID={verseKey(segment.surahNumber, verse.number)}
                                            style={[
                                                textStyle,
                                                styles.verseParagraph,
                                                speakingKey === verseKey(segment.surahNumber, verse.number) && pageStyles.playingVerse,
                                            ]}
                                            {...verseMenu.bind(verse)}
                                        >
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

            <View ref={guideTarget('meal-reader-bar')} collapsable={false}>
                <MushafPager
                    position={position}
                    onGoTo={goTo}
                    unit={mode}
                    direction="book"
                    play={readAloud.available ? {
                        playing: readAloud.speaking,
                        loading: continueReading,
                        onPress: toggleReading,
                        labels: { play: t('readAloud.listenTranslation'), stop: t('readAloud.stop') },
                    } : undefined}
                    translationLabel={translation}
                    translationActive
                    onOpenTranslation={() => setPickerVisible(true)}
                    jump={{ visible: jumpVisible, onChange: setJumpVisible }}
                    onOpenSettings={() => setSettingsVisible(true)}
                />
            </View>

            <SlidingModal visible={settingsVisible} onRequestClose={closeSettings}>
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
                        </View>
                    </View>
                </View>
            </SlidingModal>

            {verseMenu.element}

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
