import React, { useEffect, useRef } from 'react';
import { View, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';
import { VerseNumberStyle } from '@/utils/numerals';
import { SearchResultItem, SearchResult } from '@/components/SearchResultItem';
import { AppButton } from '@/components/AppButton';
import { useScreenState } from '@/hooks/useScreenState';

// A common word matches thousands of verses: they are drawn a page at a time so the screen stays responsive
const PAGE_SIZE = 50;

interface SearchResultsListProps {
    query: string;
    results: SearchResult[];
    verseNumberStyle: VerseNumberStyle;
    onResultPress: (result: SearchResult) => void;
}

export const SearchResultsList: React.FC<SearchResultsListProps> = ({
    query,
    results,
    verseNumberStyle,
    onResultPress,
}) => {
    const { common, theme } = useTheme();
    const { t } = useTranslation();
    // Kept with the screen, so coming back from a verse shows the same pages
    const [visibleCount, setVisibleCount] = useScreenState('resultsVisibleCount', PAGE_SIZE);
    const shownResults = useRef(results);
    useEffect(() => {
        if (shownResults.current === results) return;
        shownResults.current = results;
        setVisibleCount(PAGE_SIZE);
    }, [results, setVisibleCount]);

    return (
        <View style={common.flex1}>
            <Text style={[common.footerText, common.mbMd, { color: theme.secondary }]}>
                {query.length >= 2 ? t('searchScreen.resultsCount', { count: results.length }) : t('searchScreen.resultsMinChars')}
            </Text>

            <View>
                {results.slice(0, visibleCount).map((result, index) => (
                    <SearchResultItem
                        key={`${result.surah.number}-${result.verse.number}-${index}`}
                        result={result}
                        verseNumberStyle={verseNumberStyle}
                        onPress={() => onResultPress(result)}
                    />
                ))}
            </View>

            {visibleCount < results.length && (
                <AppButton
                    title={t('searchScreen.showMore', { count: Math.min(PAGE_SIZE, results.length - visibleCount) })}
                    variant="outline"
                    onPress={() => setVisibleCount(count => count + PAGE_SIZE)}
                />
            )}
        </View>
    );
};
