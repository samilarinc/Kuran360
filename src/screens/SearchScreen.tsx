import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useIsRestoredScreen, useScreenScroll, useScreenState } from '@/hooks/useScreenState';
import { Alert, StyleSheet } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from 'react-i18next';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme, Theme, useThemedStyles } from '@/contexts/ThemeContext';
import { AppHeader } from '@/components/AppHeader';
import { DownloadRequired } from '@/components/DownloadRequired';
import { SearchInput } from '@/components/SearchInput';
import { SearchFiltersPanel } from '@/components/SearchFiltersPanel';
import { SearchScope } from '@/components/SearchScopeSelector';
import { SearchHistoryBar } from '@/components/SearchHistoryBar';
import { SearchResultsList } from '@/components/SearchResultsList';
import { SearchResult } from '@/components/SearchResultItem';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { quranData, loadSurah } from '@/data/quranData';
import { useDownloadData } from '@/hooks/useDownloadData';
import { SPACING } from '@/theme';
import { findMatchRange, prepareQuery } from '@/utils/verseSearch';

interface SearchScreenProps {
    navigation: any;
    isDataAvailable: boolean;
}

type SurahFilter = 'all' | number;

export const SearchScreen: React.FC<SearchScreenProps> = ({ navigation, isDataAvailable }) => {
    const { settings, availableTranslations } = useSettings();
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const navHelpers = useNavigationHelpers();

    const [searchQuery, setSearchQuery] = useScreenState('searchQuery', '');
    const [searchScope, setSearchScope] = useScreenState<SearchScope>('searchScope', 'everywhere');
    const [selectedTranslation, setSelectedTranslation] = useScreenState('selectedTranslation', settings.favoriteTranslation);
    const [surahFilter, setSurahFilter] = useScreenState<SurahFilter>('surahFilter', 'all');
    const [selectedSurah, setSelectedSurah] = useScreenState<number | null>('selectedSurah', null);
    const [showSpecificSurah, setShowSpecificSurah] = useScreenState('showSpecificSurah', false);
    const [showTranslationDropdown, setShowTranslationDropdown] = useState(false);
    const [searchResults, setSearchResults] = useScreenState<SearchResult[]>('searchResults', []);
    const [isSearching, setIsSearching] = useState(false);
    const [expandedFilters, setExpandedFilters] = useScreenState('expandedFilters', false);
    const [useFuzzySearch, setUseFuzzySearch] = useScreenState('useFuzzySearch', false);
    const [searchHistory, setSearchHistory] = useState<string[]>([]);
    const [showHistory, setShowHistory] = useState(false);
    // Back from a verse: the kept results are shown as they were, without searching again
    const skipRestoredSearch = useRef(useIsRestoredScreen());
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
        if (!query.trim() || query.length < 2) return;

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
            setIsSearching(false);
            return;
        }
        if (searchQuery.trim().length < 2) {
            setSearchResults([]);
            setIsSearching(false);
            return;
        }

        const query = prepareQuery(searchQuery);
        if (!query) {
            setSearchResults([]);
            setIsSearching(false);
            return;
        }
        const getMatchRange = (text: string) => findMatchRange(text, query, useFuzzySearch);

        setIsSearching(true);
        // Reading every surah takes a while: a search overtaken by a newer query or filter drops its results
        let cancelled = false;
        const timeoutId = setTimeout(async () => {

            // Save to search history
            await saveSearchToHistory(searchQuery);

            setIsSearching(true);
            const results: SearchResult[] = [];

            try {
                const surahs = surahFilter === 'all'
                    ? quranData.surahs
                    : selectedSurah
                        ? quranData.surahs.filter(s => s.number === selectedSurah)
                        : quranData.surahs;

                for (const surahData of surahs) {
                    if (!surahData) continue;
                    const surah = await loadSurah(surahData.number);
                    if (cancelled) return;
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
            } catch (error) {
                if (cancelled) return;
                console.error('Search error:', error);
                Alert.alert(t('searchScreen.searchErrorTitle'), t('searchScreen.searchErrorMessage'));
            } finally {
                if (!cancelled) setIsSearching(false);
            }
        }, 400);

        return () => {
            cancelled = true;
            clearTimeout(timeoutId);
        };
        // saveSearchToHistory is intentionally excluded: its identity changes with searchHistory,
        // and including it would re-trigger this search effect right after it saves a history entry.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchQuery, searchScope, selectedTranslation, surahFilter, selectedSurah, useFuzzySearch, isDataAvailable, settings.favoriteTranslation, settings.selectedTranslations, t]);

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

    const handleResultPress = (result: SearchResult) => {
        // Verse number'ı 0-based index'e çevir (verse.number 1-based)
        const verseIndex = result.verse.number - 1;
        void navHelpers.goToSurahVerse(result.surah.number, verseIndex);
    };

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
                style={common.contentLarge}
                contentContainerStyle={common.listContent}
                keyboardShouldPersistTaps="handled"
                nestedScrollEnabled
                showsVerticalScrollIndicator={false}
            >
                <SearchInput
                    style={styles.searchContainer}
                    inputStyle={styles.searchInput}
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    placeholder={t('searchScreen.placeholder')}
                    placeholderColor={theme.secondary}
                    returnKeyType="search"
                    autoFocus={true}
                    loading={isSearching}
                    onFocus={() => setShowHistory(true)}
                    onBlur={() => setTimeout(() => setShowHistory(false), 200)}
                />

                <SearchHistoryBar
                    visible={showHistory}
                    history={searchHistory}
                    onSelect={(query) => {
                        setSearchQuery(query);
                        setShowHistory(false);
                    }}
                    onClear={clearSearchHistory}
                />

                <SearchFiltersPanel
                    expanded={expandedFilters}
                    onToggleExpanded={() => setExpandedFilters(!expandedFilters)}
                    searchScope={searchScope}
                    onChangeScope={setSearchScope}
                    selectedTranslation={selectedTranslation}
                    availableTranslations={availableTranslations}
                    showTranslationDropdown={showTranslationDropdown}
                    onToggleTranslationDropdown={() => setShowTranslationDropdown(!showTranslationDropdown)}
                    onSelectTranslation={(translation) => {
                        setSelectedTranslation(translation);
                        setShowTranslationDropdown(false);
                    }}
                    surahs={quranData.surahs}
                    surahFilter={surahFilter}
                    selectedSurah={selectedSurah}
                    showSpecificSurah={showSpecificSurah}
                    onSelectAllSurahs={() => {
                        setSurahFilter('all');
                        setShowSpecificSurah(false);
                        setSelectedSurah(null);
                    }}
                    onToggleSpecificSurah={() => {
                        if (selectedSurah) setSurahFilter(selectedSurah);
                        setShowSpecificSurah(!showSpecificSurah);
                    }}
                    onSelectSurah={(surahNumber) => {
                        setSelectedSurah(surahNumber);
                        setSurahFilter(surahNumber);
                        setShowSpecificSurah(false);
                    }}
                    useFuzzySearch={useFuzzySearch}
                    onChangeFuzzySearch={setUseFuzzySearch}
                />

                <SearchResultsList
                    query={searchQuery}
                    results={searchResults}
                    verseNumberStyle={settings.verseNumberStyle}
                    onResultPress={handleResultPress}
                />
            </ScrollView>
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme) => {
    return StyleSheet.create({
    searchContainer: {
        backgroundColor: 'transparent',
        borderWidth: 0,
        paddingHorizontal: 0,
        marginBottom: SPACING.lg,
    },
    searchInput: {
        height: 50,
        backgroundColor: theme.cardBackground,
        borderRadius: 25,
        paddingHorizontal: SPACING.lg,
        borderWidth: 2,
        borderColor: theme.border,
    },
    });
};
