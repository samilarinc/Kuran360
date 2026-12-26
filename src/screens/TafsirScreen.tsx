import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ActivityIndicator, TouchableOpacity, Linking, Platform, StyleSheet } from 'react-native';
import { FlatList, ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronRight, Play, Square } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { SelectBox } from '@/components/SelectBox';
import { useSettings } from '@/contexts/SettingsContext';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { getEdition, getSurahTafsir, getTafsirSource, isArabicEdition, TAFSIR_SOURCES, TafsirBlock, TafsirSourceId } from '@/services/tafsir';
import { ArabicText } from '@/components/ArabicText';
import { getSurahsList } from '@/data/quranData';
import { getSurahNameByNumber } from '@/utils/surahName';
import { SPACING, FONT_SIZES, Theme } from '@/theme';
import { externalLinkProps, screenLinkProps } from '@/navigation/webLinks';
import { useReadAloud } from '@/hooks/useReadAloud';
import { editionLanguage } from '@/utils/speechText';

interface TafsirScreenProps {
    navigation: any;
    /** The surah to open; Fâtiha when none */
    surahNumber?: number;
    /** Opened from a verse's tafsir button: the verse whose block is scrolled to and marked */
    verseNumber?: number;
    updateTafsirUrl?: (surahNumber: number) => void;
}

const blockId = (index: number) => `tafsir-block-${index}`;

type State = { status: 'loading' } | { status: 'error' } | { status: 'done'; blocks: TafsirBlock[] };

/**
 * Tafsir reading: a surah's tafsir from start to end, block by block. The source and the surah are picked at the top;
 * the source is remembered in the settings. Opened from the main menu, or from a verse at that verse's block.
 */
export const TafsirScreen: React.FC<TafsirScreenProps> = ({ navigation, surahNumber: initialSurah, verseNumber, updateTafsirUrl }) => {
    const { theme, common } = useTheme();
    const { t, i18n } = useTranslation();
    const { settings, updateSettings } = useSettings();
    const styles = useThemedStyles(createStyles);
    const source = getTafsirSource(settings.tafsirSource);
    const edition = getEdition(source, i18n.language);
    const [surahNumber, setSurahNumber] = useState(initialSurah ?? 1);
    // The verse to scroll to; dropped once the reader picks another surah
    const [targetVerse, setTargetVerse] = useState(initialSurah ? verseNumber : undefined);
    const [state, setState] = useState<State>({ status: 'loading' });
    const [attempt, setAttempt] = useState(0);
    const listRef = useRef<FlatList<TafsirBlock>>(null);
    const { goToSurahVerse } = useNavigationHelpers();

    useEffect(() => {
        let cancelled = false;
        setState({ status: 'loading' });
        getSurahTafsir(edition, surahNumber)
            .then(blocks => !cancelled && setState({ status: 'done', blocks }))
            .catch(() => !cancelled && setState({ status: 'error' }));
        return () => {
            cancelled = true;
        };
    }, [edition, surahNumber, attempt]);

    const blocks = state.status === 'done' ? state.blocks : [];
    const targetIndex = targetVerse ? blocks.findIndex(b => b.from <= targetVerse && targetVerse <= b.to) : -1;

    // Scroll to the verse's block once the surah's blocks are in. Web renders them all in a ScrollView (like the
    // surah screen), where scrollIntoView is exact; native uses a FlatList, retried until the block is laid out.
    const scrollAttempts = useRef(0);
    useEffect(() => {
        if (state.status !== 'done') return;
        scrollAttempts.current = 0;
        const timer = setTimeout(() => {
            if (Platform.OS === 'web') {
                const doc = (globalThis as any).document;
                if (targetIndex > 0) doc?.getElementById(blockId(targetIndex))?.scrollIntoView({ block: 'start' });
            } else if (targetIndex > 0) {
                listRef.current?.scrollToIndex({ index: targetIndex, animated: false });
            } else {
                listRef.current?.scrollToOffset({ offset: 0, animated: false });
            }
        }, 100);
        return () => clearTimeout(timer);
    }, [state, targetIndex]);

    // Reading the tafsir aloud block by block, from the verse it was opened at; the block being read is marked
    const readAloud = useReadAloud();
    const readFrom = Math.max(targetIndex, 0);
    const speakingIndex = readAloud.activeIndex === null ? -1 : readFrom + readAloud.activeIndex;
    const markedIndex = readAloud.speaking ? speakingIndex : targetIndex;
    const toggleReading = () => {
        if (readAloud.speaking) readAloud.stop();
        else readAloud.start(blocks.slice(readFrom).map(b => b.text), editionLanguage(edition));
    };
    // Another source or surah stops the reading
    useEffect(() => {
        readAloud.stop();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [edition, surahNumber]);
    // The block being read stays in view
    useEffect(() => {
        if (speakingIndex < 0) return;
        if (Platform.OS === 'web') {
            (globalThis as any).document?.getElementById(blockId(speakingIndex))?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        } else {
            listRef.current?.scrollToIndex({ index: speakingIndex, animated: true });
        }
    }, [speakingIndex]);

    const sourceOptions = useMemo(
        () => TAFSIR_SOURCES.map(s => ({ value: s.id, label: t(`tafsir.sources.${s.id}.name`) })),
        [t],
    );
    const surahOptions = useMemo(
        () => getSurahsList().map(s => ({ value: String(s.number), label: t('tafsir.surahOption', { number: s.number, name: getSurahNameByNumber(t, s.number) }) })),
        [t],
    );

    const selectSurah = (value: string) => {
        const number = Number.parseInt(value, 10);
        setSurahNumber(number);
        setTargetVerse(undefined);
        updateTafsirUrl?.(number);
    };

    const renderBlock = ({ item, index }: { item: TafsirBlock; index: number }) => (
        <View key={`${item.from}-${item.to}`} nativeID={blockId(index)} style={[styles.block, index === markedIndex && styles.blockTarget]}>
            {/* The verse numbers open the verse (the first one of a range) in the surah */}
            <TouchableOpacity
                style={[common.row, styles.blockVerses]}
                onPress={() => goToSurahVerse(surahNumber, item.from - 1)}
                {...screenLinkProps}
                accessibilityRole="link"
                activeOpacity={0.6}
            >
                <Text style={styles.blockVersesText}>
                    {item.from === item.to
                        ? t('tafsir.blockVerse', { verse: item.from })
                        : t('tafsir.blockRange', { from: item.from, to: item.to })}
                </Text>
                <ChevronRight size={14} color={theme.primary} strokeWidth={3} />
            </TouchableOpacity>
            {isArabicEdition(edition)
                ? <ArabicText style={styles.bodyArabic} selectable>{item.text}</ArabicText>
                : <Text style={styles.body} selectable>{item.text}</Text>}
        </View>
    );

    const empty = <Text style={[common.smallText, common.pMd]}>{t('tafsir.surahEmpty')}</Text>;
    const credit = (
        <Text
            style={[common.smallText, styles.credit]}
            onPress={source.sourceUrl ? () => Linking.openURL(source.sourceUrl!) : undefined} {...externalLinkProps(source.sourceUrl)}
            accessibilityRole={source.sourceUrl ? 'link' : undefined}
        >
            {t(`tafsir.sources.${source.id}.credit`)}
        </Text>
    );

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.tafsir')}
                subtitle={getSurahNameByNumber(t, surahNumber)}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />

            <View style={[common.row, styles.pickers]}>
                <SelectBox<TafsirSourceId>
                    style={styles.sourcePicker}
                    options={sourceOptions}
                    value={source.id}
                    onChange={id => updateSettings({ tafsirSource: id })}
                />
                <SelectBox style={styles.surahPicker} options={surahOptions} value={String(surahNumber)} onChange={selectSurah} />
                {readAloud.available && state.status === 'done' && blocks.length > 0 && (
                    <TouchableOpacity
                        style={styles.listenButton}
                        onPress={toggleReading}
                        accessibilityRole="button"
                        accessibilityLabel={t(readAloud.speaking ? 'readAloud.stop' : 'readAloud.listenTafsir')}
                    >
                        {readAloud.speaking
                            ? <Square size={14} color={theme.headerText} fill={theme.headerText} />
                            : <Play size={16} color={theme.headerText} fill={theme.headerText} style={styles.listenPlayIcon} />}
                    </TouchableOpacity>
                )}
            </View>

            {state.status === 'loading' && <ActivityIndicator color={theme.primary} style={common.pLg} />}
            {state.status === 'error' && (
                <View style={[common.gapSm, common.pMd]}>
                    <Text style={common.text}>{t('tafsir.loadError')}</Text>
                    <Text style={common.smallText}>{t('tafsir.downloadHint')}</Text>
                    <TouchableOpacity onPress={() => setAttempt(a => a + 1)}>
                        <Text style={[common.textStrong, common.textAccent]}>{t('tafsir.retry')}</Text>
                    </TouchableOpacity>
                </View>
            )}
            {state.status === 'done' && Platform.OS === 'web' && (
                <ScrollView style={common.flex1} contentContainerStyle={styles.content}>
                    {blocks.length ? blocks.map((item, index) => renderBlock({ item, index })) : empty}
                    {credit}
                </ScrollView>
            )}
            {state.status === 'done' && Platform.OS !== 'web' && (
                <FlatList
                    ref={listRef}
                    style={common.flex1}
                    contentContainerStyle={styles.content}
                    data={blocks}
                    keyExtractor={item => `${item.from}-${item.to}`}
                    renderItem={renderBlock}
                    extraData={markedIndex}
                    initialNumToRender={4}
                    windowSize={7}
                    onScrollToIndexFailed={({ index, averageItemLength }) => {
                        if (scrollAttempts.current++ >= 10) return;
                        listRef.current?.scrollToOffset({ offset: index * averageItemLength, animated: false });
                        setTimeout(() => listRef.current?.scrollToIndex({ index, animated: false }), 100);
                    }}
                    ListEmptyComponent={empty}
                    ListFooterComponent={credit}
                />
            )}
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    pickers: {
        gap: SPACING.sm,
        paddingHorizontal: SPACING.md,
        paddingTop: SPACING.md,
        paddingBottom: SPACING.sm,
    },
    sourcePicker: {
        flex: 3,
    },
    surahPicker: {
        flex: 2,
    },
    listenButton: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: theme.primary,
        alignItems: 'center',
        justifyContent: 'center',
        alignSelf: 'center',
    },
    // The play triangle's weight sits left of its box; nudged so it looks centered in the circle
    listenPlayIcon: {
        marginLeft: 2,
    },
    content: {
        paddingHorizontal: SPACING.md,
        paddingBottom: SPACING.md,
    },
    block: {
        ...common.card,
        padding: SPACING.md,
        marginTop: SPACING.sm,
        borderLeftWidth: 4,
        borderLeftColor: theme.border,
    },
    blockTarget: {
        borderLeftColor: theme.primary,
    },
    blockVerses: {
        alignSelf: 'flex-start',
        gap: 2,
        marginBottom: SPACING.sm,
    },
    blockVersesText: {
        fontSize: FONT_SIZES.small,
        fontWeight: '700',
        color: theme.primary,
    },
    body: {
        ...common.mealText,
    },
    // An Arabic tafsir: prose rather than verse, so smaller than the verse text and without its bold weight
    bodyArabic: {
        fontSize: FONT_SIZES.arabic - 4,
        lineHeight: (FONT_SIZES.arabic - 4) * 1.8,
        textAlign: 'right',
        writingDirection: 'rtl',
        color: theme.text,
    },
    credit: {
        textAlign: 'center',
        paddingVertical: SPACING.lg,
    },
});
