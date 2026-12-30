import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, Linking, Platform, StyleSheet, useWindowDimensions } from 'react-native';
import { FlatList, ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BookOpenText, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Play, Square } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { ArabicText } from '@/components/ArabicText';
import { ErrorView } from '@/components/ErrorView';
import { LoadingView } from '@/components/LoadingView';
import { RuledChoiceStrip } from '@/components/RuledChoiceStrip';
import { SurahVersePickerModal } from '@/components/SurahVersePickerModal';
import { useDataAvailability } from '@/contexts/DataAvailabilityContext';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { getSurahsList, loadSurah } from '@/data/quranData';
import { useReadAloud } from '@/hooks/useReadAloud';
import { externalLinkProps, screenLinkProps } from '@/navigation/webLinks';
import { getEdition, getSurahTafsir, getTafsirSource, isArabicEdition, TAFSIR_SOURCES, TafsirBlock } from '@/services/tafsir';
import { FONT_SIZES, SPACING, Theme, TOUCH } from '@/theme';
import { Verse } from '@/types';
import { getSpacedArabicText } from '@/utils/arabicText';
import { formatVerseNumber } from '@/utils/numerals';
import { editionLanguage } from '@/utils/speechText';
import { getSurahNameByNumber } from '@/utils/surahName';
import {
    anchorVerse, MAX_VERSES_SHOWN, neighboursOf, passageAt, shortenedVerses, splitParagraphs, TafsirNeighbour, TafsirPlace, toPassages,
} from '@/utils/tafsirPassages';
import { guideTarget } from '@/services/guide';

interface TafsirScreenProps {
    navigation: any;
    /** The surah to open; Fâtiha when none */
    surahNumber?: number;
    /** The verse whose passage is opened; the surah's first passage when none */
    verseNumber?: number;
    updateTafsirUrl?: (surahNumber: number, verseNumber: number) => void;
}

/** From this width on the verses stand beside the commentary instead of over it */
const WIDE_BREAKPOINT = 900;
/** The commentary's measure: about 75 characters of the reading serif */
const MEASURE = 660;
const VERSE_COLUMN = 340;

const paragraphId = (index: number) => `tafsir-paragraph-${index}`;

/** What was loaded and for which edition and surah: an answer for another one counts as still loading */
type Loaded = { key: string; blocks: TafsirBlock[] | null };

/** A row of the page. The rows are listed rather than nested, so phones draw only those near the screen. */
interface Row {
    key: string;
    node: React.ReactElement;
}

/**
 * Tafsir reading, laid out like a manuscript's text and commentary: one passage (a verse or a group of verses) at a
 * time, its verses and translation always with it. The source is picked at the top and remembered in the settings.
 */
export const TafsirScreen: React.FC<TafsirScreenProps> = ({ navigation, surahNumber, verseNumber, updateTafsirUrl }) => {
    const { theme, common } = useTheme();
    const { t, i18n } = useTranslation();
    const { settings, updateSettings } = useSettings();
    const styles = useThemedStyles(createStyles);
    const { goToSurahVerse } = useNavigationHelpers();
    const { isDataAvailable } = useDataAvailability();
    const { width: windowWidth } = useWindowDimensions();
    const wide = windowWidth >= WIDE_BREAKPOINT;

    const source = getTafsirSource(settings.tafsirSource);
    const edition = getEdition(source, i18n.language);
    const [place, setPlace] = useState<TafsirPlace>({
        surah: surahNumber ?? 1,
        anchor: (surahNumber && verseNumber) || 'first',
    });
    const { surah } = place;
    const verseCount = useMemo(() => getSurahsList().find(s => s.number === surah)?.verseCount ?? 1, [surah]);

    const [loaded, setLoaded] = useState<Loaded | null>(null);
    const [attempt, setAttempt] = useState(0);
    const loadKey = `${edition}/${surah}/${attempt}`;
    useEffect(() => {
        let cancelled = false;
        getSurahTafsir(edition, surah)
            .then(blocks => { if (!cancelled) setLoaded({ key: loadKey, blocks }); })
            .catch(() => { if (!cancelled) setLoaded({ key: loadKey, blocks: null }); });
        return () => { cancelled = true; };
    }, [edition, surah, loadKey]);

    // The verses come from the app's own data; without it (not downloaded) the tafsir is read alone
    const [surahVerses, setSurahVerses] = useState<{ surah: number; verses: Verse[] } | null>(null);
    useEffect(() => {
        let cancelled = false;
        loadSurah(surah)
            .then(data => data?.verses ?? [])
            .catch(() => [])
            .then(verses => { if (!cancelled) setSurahVerses({ surah, verses }); });
        return () => { cancelled = true; };
    }, [surah, isDataAvailable]);

    const blocks = loaded?.key === loadKey ? loaded.blocks : undefined;
    const verses = surahVerses?.surah === surah ? surahVerses.verses : undefined;
    const loading = blocks === undefined || verses === undefined;
    const failed = blocks === null;

    const passages = useMemo(() => (blocks ? toPassages(blocks, verseCount) : null), [blocks, verseCount]);
    // Until the passages are in (or when they can't be loaded) the asked verse stands alone
    const { passage, verse } = useMemo(() => {
        if (passages) return passageAt(passages, place.anchor, verseCount);
        const asked = anchorVerse(place.anchor, verseCount);
        return { passage: { from: asked, to: asked, text: null }, verse: asked };
    }, [passages, place.anchor, verseCount]);
    const { previous, next } = passages ? neighboursOf(passages, passage, surah) : { previous: null, next: null };
    const paragraphs = useMemo(() => splitParagraphs(passage.text ?? ''), [passage.text]);
    const passageKey = `${edition}/${surah}/${passage.from}`;

    // The first or last passage becomes a verse once known, so another source opens at that same verse
    useEffect(() => {
        if (!passages) return;
        updateTafsirUrl?.(surah, verse);
        setPlace(current => (current.surah === surah && current.anchor !== verse ? { surah, anchor: verse } : current));
    }, [passages, surah, verse, updateTafsirUrl]);

    const [allVersesFor, setAllVersesFor] = useState<string | null>(null);
    const allVerses = allVersesFor === passageKey;
    const [pickerOpen, setPickerOpen] = useState(false);
    // The room the page has, which the verse column may fill at most
    const [viewport, setViewport] = useState(0);

    const readAloud = useReadAloud();
    const { stop: stopReading } = readAloud;
    const toggleReading = () => {
        if (readAloud.speaking) stopReading();
        else readAloud.start(paragraphs, editionLanguage(edition));
    };
    useEffect(() => stopReading(), [passageKey, stopReading]);

    const verseRows: Row[] = [];
    const commentaryRows: Row[] = [];

    const shown = allVerses ? passage : shortenedVerses(passage.from, passage.to, verse);
    const passageLength = passage.to - passage.from + 1;
    for (const item of verses ?? []) {
        if (item.number < shown.from || item.number > shown.to) continue;
        verseRows.push({
            key: `verse-${item.number}`,
            node: (
                <View style={styles.verse}>
                    <ArabicText
                        style={[common.arabicText, { fontSize: settings.surahFontSize, lineHeight: settings.surahFontSize * 2 }]}
                        selectable
                    >
                        {getSpacedArabicText(item)}
                    </ArabicText>
                    <Text style={styles.meal} selectable>
                        <Text style={styles.verseNumber}>{formatVerseNumber(item.number, settings.verseNumberStyle)}. </Text>
                        {item.allTranslations?.[settings.favoriteTranslation] || item.translation}
                    </Text>
                </View>
            ),
        });
    }
    const hasVerses = verseRows.length > 0;
    const VersesIcon = allVerses ? ChevronUp : ChevronDown;
    verseRows.push({
        key: 'verse-actions',
        node: (
            <View style={styles.verseActions}>
                {hasVerses && passageLength > MAX_VERSES_SHOWN && (
                    <TouchableOpacity
                        style={styles.action}
                        onPress={() => setAllVersesFor(allVerses ? null : passageKey)}
                        activeOpacity={0.6}
                        accessibilityRole="button"
                        accessibilityState={{ expanded: allVerses }}
                    >
                        <Text style={styles.actionText}>
                            {allVerses ? t('tafsir.fewerVerses') : t('tafsir.allVerses', { count: passageLength })}
                        </Text>
                        <VersesIcon size={16} color={theme.iconPrimary} />
                    </TouchableOpacity>
                )}
                <TouchableOpacity
                    ref={guideTarget('tafsir-surah-link')}
                    style={[styles.action, styles.readerLink]}
                    onPress={() => goToSurahVerse(surah, verse - 1)}
                    activeOpacity={0.6}
                    accessibilityRole="link"
                    {...screenLinkProps}
                >
                    <Text style={styles.actionText}>{t('tafsir.readInSurah')}</Text>
                    <ChevronRight size={16} color={theme.iconPrimary} />
                </TouchableOpacity>
            </View>
        ),
    });

    const versesText = ({ from, to }: { from: number; to: number }) =>
        (from === to ? t('tafsir.blockVerse', { verse: from }) : t('tafsir.blockRange', { from, to }));

    const footLink = (neighbour: TafsirNeighbour | null, direction: 'previous' | 'next') => {
        if (!neighbour) return <View />;
        const name = neighbour.verses ? versesText(neighbour.verses) : getSurahNameByNumber(t, neighbour.surah);
        return (
            <TouchableOpacity
                style={[styles.action, styles.footLink]}
                onPress={() => setPlace({ surah: neighbour.surah, anchor: neighbour.anchor })}
                activeOpacity={0.6}
                accessibilityRole="button"
                accessibilityLabel={t(`tafsir.${direction}`, { place: name })}
            >
                {direction === 'previous' && <ChevronLeft size={20} color={theme.accent} />}
                <Text style={[styles.actionText, styles.footText]}>{name}</Text>
                {direction === 'next' && <ChevronRight size={20} color={theme.accent} />}
            </TouchableOpacity>
        );
    };

    if (failed) {
        commentaryRows.push({
            key: 'error',
            node: (
                <View style={styles.error}>
                    <ErrorView text={t('tafsir.loadError')} retryText={t('tafsir.retry')} onRetry={() => setAttempt(n => n + 1)} />
                </View>
            ),
        });
    } else {
        if (paragraphs.length === 0) {
            commentaryRows.push({ key: 'none', node: <Text style={[common.mealText, styles.none]}>{t('tafsir.noCommentary')}</Text> });
        }
        paragraphs.forEach((paragraph, index) => commentaryRows.push({
            key: `paragraph-${index}`,
            node: (
                <View nativeID={paragraphId(index)} style={styles.paragraph}>
                    {readAloud.activeIndex === index && <View style={styles.readingMark} />}
                    {isArabicEdition(edition)
                        ? <ArabicText style={styles.bodyArabic} selectable>{paragraph}</ArabicText>
                        : <Text style={common.mealText} selectable>{paragraph}</Text>}
                </View>
            ),
        }));
        if (paragraphs.length > 0) {
            commentaryRows.push({
                key: 'credit',
                node: (
                    <Text
                        style={[common.smallText, styles.credit]}
                        onPress={source.sourceUrl ? () => Linking.openURL(source.sourceUrl!) : undefined}
                        {...externalLinkProps(source.sourceUrl)}
                        accessibilityRole={source.sourceUrl ? 'link' : undefined}
                    >
                        {t(`tafsir.sources.${source.id}.credit`)}
                    </Text>
                ),
            });
        }
        commentaryRows.push({
            key: 'foot',
            node: (
                <View style={styles.foot}>
                    {footLink(previous, 'previous')}
                    {footLink(next, 'next')}
                </View>
            ),
        });
    }

    const pageRows = wide ? commentaryRows : [...verseRows, { key: 'rule', node: <View style={styles.rule} /> }, ...commentaryRows];

    // The paragraph being read stays in view
    const listRef = useRef<FlatList<Row>>(null);
    const readingRow = readAloud.activeIndex === null ? -1 : pageRows.findIndex(row => row.key === `paragraph-${readAloud.activeIndex}`);
    useEffect(() => {
        if (readAloud.activeIndex === null) return;
        if (Platform.OS === 'web') {
            (globalThis as any).document?.getElementById(paragraphId(readAloud.activeIndex))?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        } else if (readingRow >= 0) {
            listRef.current?.scrollToIndex({ index: readingRow, animated: true });
        }
    }, [readAloud.activeIndex, readingRow]);

    const all = (rows: Row[]) => rows.map(row => <React.Fragment key={row.key}>{row.node}</React.Fragment>);

    // Keyed by the passage, so each one opens at its top
    const renderPage = () => {
        if (Platform.OS === 'web') {
            // One scroll for the whole page: the verse column sticks to its top, and scrolls by itself only when it
            // is taller than the window
            return (
                <ScrollView
                    key={passageKey}
                    style={common.flex1}
                    contentContainerStyle={wide ? styles.spread : styles.page}
                    onLayout={e => setViewport(e.nativeEvent.layout.height)}
                >
                    {wide && <View style={[styles.verseColumn, webSticky, viewport > 0 && { maxHeight: viewport }]}>{all(verseRows)}</View>}
                    {wide ? <View style={styles.commentaryColumn}>{all(pageRows)}</View> : all(pageRows)}
                </ScrollView>
            );
        }
        const list = (
            <FlatList
                key={passageKey}
                ref={listRef}
                style={[common.flex1, wide && styles.nativeCommentary]}
                contentContainerStyle={wide ? styles.commentaryColumn : styles.page}
                data={pageRows}
                keyExtractor={row => row.key}
                renderItem={({ item }) => item.node}
                initialNumToRender={8}
                windowSize={7}
                onScrollToIndexFailed={({ index, averageItemLength }) =>
                    listRef.current?.scrollToOffset({ offset: index * averageItemLength, animated: true })}
            />
        );
        if (!wide) return list;
        return (
            <View style={[common.flex1, styles.spread]}>
                <ScrollView key={passageKey} style={styles.nativeVerseColumn} contentContainerStyle={styles.verseColumn}>
                    {all(verseRows)}
                </ScrollView>
                {list}
            </View>
        );
    };

    const range = passage.from === passage.to ? `${passage.from}` : `${passage.from}–${passage.to}`;
    const surahName = getSurahNameByNumber(t, surah);
    // Going back into a surah opens its last passage, whose verses aren't known until it is loaded
    const title = loading && typeof place.anchor !== 'number' ? surahName : `${surahName} ${range}`;

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={title}
                onTitlePress={() => setPickerOpen(true)}
                titleAccessibilityLabel={t('tafsir.pickVerse', { place: title })}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />

            <View ref={guideTarget('tafsir-sources')} collapsable={false} style={[common.row, styles.sources]}>
                <RuledChoiceStrip
                    options={TAFSIR_SOURCES.map(({ id }) => ({ value: id, label: t(`tafsir.sources.${id}.short`) }))}
                    value={source.id}
                    onChange={id => updateSettings({ tafsirSource: id })}
                    accessibilityLabel={t('tafsir.settingsTitle')}
                />
                {readAloud.available && !loading && paragraphs.length > 0 && (
                    <TouchableOpacity
                        ref={guideTarget('tafsir-listen')}
                        style={styles.listenButton}
                        onPress={toggleReading}
                        accessibilityRole="button"
                        accessibilityLabel={t(readAloud.speaking ? 'readAloud.stop' : 'readAloud.listenTafsir')}
                    >
                        {readAloud.speaking
                            ? <Square size={16} color={theme.iconPrimary} fill={theme.iconPrimary} />
                            : <Play size={18} color={theme.iconPrimary} fill={theme.iconPrimary} />}
                    </TouchableOpacity>
                )}
            </View>

            {loading ? <LoadingView /> : renderPage()}

            <SurahVersePickerModal
                visible={pickerOpen}
                singleOnly
                title={t('goToVerse.title')}
                confirmTitle={t('tafsir.openVerse')}
                confirmIcon={<BookOpenText size={16} color={theme.headerText} />}
                selection={{ surahNumber: surah, scope: 'single', fromVerse: verse, toVerse: verse }}
                onSelect={picked => setPlace({ surah: picked.surahNumber, anchor: picked.fromVerse })}
                onClose={() => setPickerOpen(false)}
            />
        </SafeAreaView>
    );
};

// Web-only values that React Native's style types don't know
const webSticky = { position: 'sticky', top: 0, alignSelf: 'flex-start', overflowY: 'auto' } as object;

const createStyles = (theme: Theme, common: CommonStyles) => {
    const gildedRule = theme.accent + '80';
    return StyleSheet.create({
        sources: {
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: theme.border,
        },
        listenButton: {
            width: TOUCH.min,
            height: TOUCH.min,
            alignItems: 'center',
            justifyContent: 'center',
        },
        page: {
            width: '100%',
            maxWidth: MEASURE + SPACING.lg * 2,
            alignSelf: 'center',
            paddingHorizontal: SPACING.lg,
            paddingTop: SPACING.md,
            paddingBottom: SPACING.xl,
        },
        // The two columns of a wide screen, centered together
        spread: {
            flexDirection: 'row',
            justifyContent: 'center',
            minHeight: '100%',
        },
        verseColumn: {
            width: VERSE_COLUMN,
            padding: SPACING.lg,
        },
        nativeVerseColumn: {
            flexGrow: 0,
            flexShrink: 0,
            width: VERSE_COLUMN,
        },
        nativeCommentary: {
            maxWidth: MEASURE + SPACING.xl * 2,
        },
        commentaryColumn: {
            flexGrow: 1,
            flexShrink: 1,
            maxWidth: MEASURE + SPACING.xl * 2,
            paddingHorizontal: SPACING.xl,
            paddingTop: SPACING.lg,
            paddingBottom: SPACING.xl,
            borderLeftWidth: 1,
            borderLeftColor: gildedRule,
        },
        verse: {
            gap: SPACING.sm,
            marginBottom: SPACING.lg,
        },
        // The meal belongs to the verse, so it is set in the ink green; the commentary keeps the text color
        meal: {
            ...common.mealText,
            color: theme.iconPrimary,
        },
        verseNumber: {
            color: theme.accent,
        },
        verseActions: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            columnGap: SPACING.lg,
        },
        action: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.xs,
            minHeight: TOUCH.min,
        },
        actionText: {
            fontSize: FONT_SIZES.small + 2,
            fontWeight: '600',
            color: theme.iconPrimary,
        },
        readerLink: {
            marginLeft: 'auto',
        },
        rule: {
            height: 1,
            marginTop: SPACING.xs,
            marginBottom: SPACING.lg,
            backgroundColor: gildedRule,
        },
        paragraph: {
            marginBottom: SPACING.md,
        },
        // Beside the paragraph being read aloud, in the page's margin
        readingMark: {
            position: 'absolute',
            left: -SPACING.md,
            top: 0,
            bottom: 0,
            width: 2,
            backgroundColor: theme.accent,
        },
        // An Arabic tafsir: prose rather than verse, so smaller than the verse text and without its bold weight
        bodyArabic: {
            fontSize: FONT_SIZES.arabic - 4,
            lineHeight: (FONT_SIZES.arabic - 4) * 1.8,
            textAlign: 'right',
            writingDirection: 'rtl',
            color: theme.text,
        },
        none: {
            color: theme.textSecondary,
            marginBottom: SPACING.lg,
        },
        // ErrorView fills its parent, which has no height of its own in a scrolled page
        error: {
            minHeight: 220,
        },
        credit: {
            paddingVertical: SPACING.md,
        },
        foot: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            gap: SPACING.md,
            paddingTop: SPACING.sm,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: theme.border,
        },
        footLink: {
            flexShrink: 1,
        },
        footText: {
            flexShrink: 1,
        },
    });
};
