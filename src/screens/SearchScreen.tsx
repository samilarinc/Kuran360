import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useIsRestoredScreen, useScreenScroll, useScreenState } from '@/hooks/useScreenState';
import { Alert, Platform, StyleSheet, Text, TextStyle, TouchableOpacity } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from 'react-i18next';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme, Theme, useThemedStyles } from '@/contexts/ThemeContext';
import { AppHeader } from '@/components/AppHeader';
import { DownloadRequired } from '@/components/DownloadRequired';
import { SearchInput } from '@/components/SearchInput';
import { SearchFilters, SearchScope } from '@/components/SearchFilters';
import { SearchHistoryList } from '@/components/SearchHistoryList';
import { SurahEdge } from '@/components/SurahEdge';
import { VerseHits } from '@/components/VerseHits';
import { SearchResult } from '@/components/SearchResultItem';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { quranData, loadSurah } from '@/data/quranData';
import { HAS_SPEECH } from '@/data/menuTools';
import { TRANSLATION_FONT_FAMILY } from '@/constants/fonts';
import { isCapturingNavigation, screenLinkProps } from '@/navigation/webLinks';
import { useDownloadData } from '@/hooks/useDownloadData';
import { SPACING, TOUCH } from '@/theme';
import { findMatchRange, prepareQuery } from '@/utils/verseSearch';

interface SearchScreenProps {
    navigation: any;
    isDataAvailable: boolean;
}

const SURAH_COUNT = 114;
const MIN_QUERY = 2;
// Near spellings are looked for from this many letters on (utils/verseSearch.ts)
const MIN_FUZZY_QUERY = 4;
// How often the results found so far are drawn while the search goes on
const PROGRESS_MS = 120;

export const SearchScreen: React.FC<SearchScreenProps> = ({ navigation, isDataAvailable }) => {
    const { settings, availableTranslations } = useSettings();
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const navHelpers = useNavigationHelpers();

    const [searchQuery, setSearchQuery] = useScreenState('searchQuery', '');
    const [searchScope, setSearchScope] = useScreenState<SearchScope>('searchScope', 'everywhere');
    const [selectedTranslation, setSelectedTranslation] = useScreenState('selectedTranslation', settings.favoriteTranslation);
    const [selectedSurah, setSelectedSurah] = useScreenState<number | null>('selectedSurah', null);
    const [searchResults, setSearchResults] = useScreenState<SearchResult[]>('searchResults', []);
    // How many surahs the search has gone through; all of them once it is done
    const [scanned, setScanned] = useScreenState('scanned', 0);
    const [useFuzzySearch, setUseFuzzySearch] = useScreenState('useFuzzySearch', false);
    const [searchHistory, setSearchHistory] = useState<string[]>([]);
    // Back from a verse: the kept results are shown as they were, without searching again
    const skipRestoredSearch = useRef(useIsRestoredScreen() && scanned === SURAH_COUNT);
    const scroll = useScreenScroll();
    const {
        downloading,
        downloadProgress,
        downloadStatus,
        downloadedBytes,
        totalBytes,
        handleDownloadData,
    } = useDownloadData({ isDataAvailable });

    // Search history cache key
    const SEARCH_HISTORY_KEY = 'quran_search_history';

    // Load search history on component mount
    useEffect(() => {
        const loadSearchHistory = async () => {
            try {
                const history = await AsyncStorage.getItem(SEARCH_HISTORY_KEY);
                if (history) {
                    setSearchHistory(JSON.parse(history));
                }
            } catch (error) {
                console.error('Error loading search history:', error);
            }
        };
        void loadSearchHistory();
    }, []);

    // Save search to history
    const saveSearchToHistory = useCallback(async (query: string) => {
        if (!query.trim() || query.trim().length < MIN_QUERY) return;

        try {
            const newHistory = [query, ...searchHistory.filter(h => h !== query)].slice(0, 10); // Keep last 10 searches
            setSearchHistory(newHistory);
            await AsyncStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(newHistory));
        } catch (error) {
            console.error('Error saving search history:', error);
        }
    }, [searchHistory]);

    // Clear search history
    const clearSearchHistory = useCallback(async () => {
        try {
            setSearchHistory([]);
            await AsyncStorage.removeItem(SEARCH_HISTORY_KEY);
        } catch (error) {
            console.error('Error clearing search history:', error);
        }
    }, []);

    // Debounced search
    useEffect(() => {
        if (skipRestoredSearch.current) {
            skipRestoredSearch.current = false;
            return;
        }
        if (!isDataAvailable) {
            setSearchResults([]);
            setScanned(0);
            return;
        }
        if (searchQuery.trim().length < MIN_QUERY) {
            setSearchResults([]);
            setScanned(0);
            return;
        }

        const query = prepareQuery(searchQuery);
        if (!query) {
            setSearchResults([]);
            setScanned(SURAH_COUNT);
            return;
        }
        const getMatchRange = (text: string) => findMatchRange(text, query, useFuzzySearch);

        // Reading every surah takes a while: a search overtaken by a newer query or filter drops its results
        let cancelled = false;
        const timeoutId = setTimeout(async () => {
            setSearchResults([]);
            setScanned(0);
            let drawnAt = Date.now();
            const results: SearchResult[] = [];

            try {
                for (const [index, surahData] of quranData.surahs.entries()) {
                    if (!surahData) continue;
                    const surah = await loadSurah(surahData.number);
                    if (cancelled) return;
                    if (Date.now() - drawnAt >= PROGRESS_MS) {
                        drawnAt = Date.now();
                        setSearchResults([...results]);
                        setScanned(index);
                    }
                    if (!surah) continue;
                    // Hand the screen back between surahs, or typing and scrolling freeze for the whole search
                    await new Promise(resolve => setTimeout(resolve, 0));
                    if (cancelled) return;

                    for (const verse of surah.verses) {
                        // Search in Arabic text
                        const arabicMatchRange = (searchScope === 'everywhere' || searchScope === 'arabic')
                            ? getMatchRange(verse.arabicText)
                            : null;
                        if (arabicMatchRange) {
                            results.push({
                                verse,
                                surah,
                                matchedText: verse.arabicText,
                                matchedField: 'arabic',
                                matchedRange: arabicMatchRange,
                            });
                            continue;
                        }

                        // Search in transliteration
                        const transliterationMatchRange = (searchScope === 'everywhere' || searchScope === 'transliteration')
                            ? getMatchRange(verse.transliteration || '')
                            : null;
                        if (verse.transliteration && transliterationMatchRange) {
                            results.push({
                                verse,
                                surah,
                                matchedText: verse.transliteration,
                                matchedField: 'transliteration',
                                matchedRange: transliterationMatchRange,
                            });
                            continue;
                        }

                        // Search in translations
                        if (verse.allTranslations && searchScope !== 'arabic' && searchScope !== 'transliteration') {
                            let translationsToSearch: string[] = [];

                            switch (searchScope) {
                                case 'everywhere':
                                    translationsToSearch = settings.selectedTranslations;
                                    break;
                                case 'favorite':
                                    translationsToSearch = [settings.favoriteTranslation];
                                    break;
                                case 'selected':
                                    translationsToSearch = [selectedTranslation];
                                    break;
                                case 'all-translations':
                                    translationsToSearch = Object.keys(verse.allTranslations);
                                    break;
                            }

                            for (const translationName of translationsToSearch) {
                                const translationText = verse.allTranslations[translationName];
                                const translationMatchRange = translationText
                                    ? getMatchRange(translationText)
                                    : null;
                                if (translationText && translationMatchRange) {
                                    results.push({
                                        verse,
                                        surah,
                                        matchedText: translationText,
                                        matchedField: 'translation',
                                        matchedRange: translationMatchRange,
                                        translationName
                                    });
                                    break; // Don't add same verse multiple times for different translations
                                }
                            }
                        }
                    }
                }

                setSearchResults(results);
                setScanned(SURAH_COUNT);
            } catch (error) {
                if (cancelled) return;
                console.error('Search error:', error);
                Alert.alert(t('searchScreen.searchErrorTitle'), t('searchScreen.searchErrorMessage'));
            }
        }, 400);

        return () => {
            cancelled = true;
            clearTimeout(timeoutId);
        };
    }, [searchQuery, searchScope, selectedTranslation, useFuzzySearch, isDataAvailable, settings.favoriteTranslation, settings.selectedTranslations, t, setSearchResults, setScanned]);

    const counts = useMemo(() => {
        const perSurah = new Array<number>(SURAH_COUNT).fill(0);
        for (const result of searchResults) perSurah[result.surah.number - 1] += 1;
        return perSurah;
    }, [searchResults]);
    const shownResults = useMemo(
        () => (selectedSurah ? searchResults.filter(result => result.surah.number === selectedSurah) : searchResults),
        [searchResults, selectedSurah],
    );

    const openResult = (result: SearchResult) => {
        // A right click replays the press only to learn the address
        if (!isCapturingNavigation()) void saveSearchToHistory(searchQuery);
        // Verse numbers start at 1, the index at 0
        void navHelpers.goToSurahVerse(result.surah.number, result.verse.number - 1);
    };
    const latestOpenResult = useRef(openResult);
    latestOpenResult.current = openResult;
    const handleResultPress = useCallback((result: SearchResult) => latestOpenResult.current(result), []);

    if (!isDataAvailable) {
        return (
            <SafeAreaView edges={['left', 'right']} style={common.container}>
                <AppHeader
                    title={t('searchScreen.title')}
                    showBackButton={true}
                    onBackPress={() => navigation.goBack()}
                    showHomeButton={true}
                    onHomePress={() => navigation.navigate('Main')}
                />
                <DownloadRequired
                    title={t('searchScreen.downloadTitle')}
                    description={t('searchScreen.downloadDescription')}
                    totalBytes={totalBytes}
                    downloading={downloading}
                    downloadProgress={downloadProgress}
                    downloadStatus={downloadStatus}
                    downloadedBytes={downloadedBytes}
                    onDownloadPress={handleDownloadData}
                />
            </SafeAreaView>
        );
    }

    const hasQuery = searchQuery.trim().length >= MIN_QUERY;
    const nothingFound = hasQuery && scanned === SURAH_COUNT && shownResults.length === 0;
    // What else to try with the same word
    const otherSearches = !nothingFound ? [] : [
        ...(selectedSurah && searchResults.length > 0
            ? [{ title: t('searchScreen.surahFilter.all'), onPress: () => setSelectedSurah(null) }]
            : [
                ...(!useFuzzySearch && searchQuery.trim().length >= MIN_FUZZY_QUERY
                    ? [{ title: t('searchScreen.matchType.fuzzy'), onPress: () => setUseFuzzySearch(true) }] : []),
                ...(searchScope !== 'all-translations'
                    ? [{ title: t('searchScreen.searchAllTranslations'), onPress: () => setSearchScope('all-translations') }] : []),
            ]),
        ...(HAS_SPEECH ? [{ title: t('searchMenu.topicTitle'), onPress: () => navigation.navigate('TopicSearch'), link: true }] : []),
    ];

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('searchScreen.title')}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />

            <ScrollView
                {...scroll}
                style={common.flex1}
                contentContainerStyle={styles.content}
                keyboardShouldPersistTaps="handled"
                nestedScrollEnabled
                showsVerticalScrollIndicator={false}
            >
                <SearchInput
                    icon
                    iconColor={theme.accent}
                    style={styles.searchContainer}
                    inputStyle={[styles.searchInput, noOutline]}
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    onClear={() => setSearchQuery('')}
                    onSubmit={() => { void saveSearchToHistory(searchQuery); }}
                    placeholder={t('searchScreen.placeholder')}
                    returnKeyType="search"
                    autoFocus={true}
                />

                {hasQuery ? (
                    <SurahEdge counts={counts} scanned={scanned} selectedSurah={selectedSurah} onSelect={setSelectedSurah} />
                ) : (
                    <Text style={[common.smallText, styles.minChars]}>{t('searchScreen.resultsMinChars')}</Text>
                )}

                <SearchFilters
                    scope={searchScope}
                    onChangeScope={setSearchScope}
                    translation={selectedTranslation}
                    translations={availableTranslations}
                    onChangeTranslation={setSelectedTranslation}
                    surahs={quranData.surahs}
                    counts={counts}
                    selectedSurah={selectedSurah}
                    onChangeSurah={setSelectedSurah}
                    fuzzy={useFuzzySearch}
                    onChangeFuzzy={setUseFuzzySearch}
                />

                {!hasQuery && (
                    <SearchHistoryList
                        history={searchHistory}
                        onSelect={query => {
                            setSearchQuery(query);
                            void saveSearchToHistory(query);
                        }}
                        onClear={clearSearchHistory}
                    />
                )}

                {otherSearches.map(({ title, onPress, link }) => (
                    <TouchableOpacity
                        key={title}
                        style={styles.otherSearch}
                        onPress={onPress}
                        activeOpacity={0.6}
                        accessibilityRole={link ? 'link' : 'button'}
                        {...(link && screenLinkProps)}
                    >
                        <Text style={[common.text, common.flex1]}>{title}</Text>
                        <ChevronRight size={16} color={theme.accent} />
                    </TouchableOpacity>
                ))}

                {hasQuery && (
                    <VerseHits
                        results={shownResults}
                        counts={counts}
                        searchKey={JSON.stringify([searchQuery, searchScope, selectedTranslation, useFuzzySearch, selectedSurah])}
                        verseNumberStyle={settings.verseNumberStyle}
                        onPress={handleResultPress}
                    />
                )}
            </ScrollView>
        </SafeAreaView>
    );
};

// The gilded rule under the word stands in for the browser's focus ring
const noOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : undefined;

const createStyles = (theme: Theme) => StyleSheet.create({
    // The same column as the hadith pages, so wide screens don't stretch the lines
    content: {
        width: '100%',
        maxWidth: 720,
        alignSelf: 'center',
        paddingHorizontal: SPACING.md,
        paddingTop: SPACING.sm,
        paddingBottom: SPACING.xl * 3,
    },
    searchContainer: {
        backgroundColor: 'transparent',
        borderWidth: 0,
        borderBottomWidth: 2,
        borderColor: theme.accent,
        borderRadius: 0,
        paddingHorizontal: 0,
    },
    searchInput: {
        height: 56,
        fontFamily: TRANSLATION_FONT_FAMILY,
        fontSize: 20,
    },
    minChars: { marginTop: SPACING.sm },
    otherSearch: {
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: TOUCH.min,
        borderBottomWidth: 1,
        borderBottomColor: theme.border,
    },
});
