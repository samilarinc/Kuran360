import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, NativeScrollEvent, NativeSyntheticEvent, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react-native';
import { AppHeader } from '@/components/AppHeader';
import { ErrorView } from '@/components/ErrorView';
import { LoadingView } from '@/components/LoadingView';
import { RuledHeading } from '@/components/RuledHeading';
import { FlatList } from '@/components/Scrollable';
import { SearchInput } from '@/components/SearchInput';
import { CommonStyles, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { externalLinkProps, screenLinkProps } from '@/navigation/webLinks';
import {
    getHadithIndex, HADITH_SOURCE_NAME, hadithLanguage, HadithIndex, hadithSourceUrl, HadithSummary, HadithTopic, searchHadiths,
} from '@/services/hadith';
import { LINE_HEIGHTS, SPACING, Theme } from '@/theme';
import { guideTarget } from '@/services/guide';

type Row =
    | { kind: 'heading'; key: string; title: string }
    | { kind: 'topic'; key: string; topic: HadithTopic; first: boolean; last: boolean }
    | { kind: 'hadith'; key: string; hadith: HadithSummary; first: boolean; last: boolean };

const topicRows = (topics: HadithTopic[]): Row[] => topics.map((topic, i) => ({
    kind: 'topic', key: `topic-${topic.id}`, topic, first: i === 0, last: i === topics.length - 1,
}));

const hadithRows = (hadiths: HadithSummary[]): Row[] => hadiths.map((hadith, i) => ({
    kind: 'hadith', key: `hadith-${hadith.id}`, hadith, first: i === 0, last: i === hadiths.length - 1,
}));

/** Where each list was left (0 is the topics page), so coming back from a hadith finds the same place */
const places = new Map<number, { query: string; offset: number; rows: number }>();

const ROWS_AT_ONCE = 20;

interface HadithsScreenProps {
    navigation: any;
    /** The topic to list; every topic when none */
    topicId?: number;
}

/** Hadiths by topic: the topics under their main headings, or one topic's subtopics and hadiths. Search covers what the page lists. */
export const HadithsScreen: React.FC<HadithsScreenProps> = ({ navigation, topicId = 0 }) => {
    const { theme, common } = useTheme();
    const { t, i18n } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const language = hadithLanguage(i18n.language);
    const [index, setIndex] = useState<HadithIndex | null>(null);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [place] = useState(() => places.get(topicId));
    const [query, setQuery] = useState(place?.query ?? '');
    const listRef = useRef<any>(null);
    const restored = useRef(!place?.offset);
    const seenRows = useRef(place?.rows ?? ROWS_AT_ONCE);

    useEffect(() => {
        let cancelled = false;
        setFailed(false);
        getHadithIndex(language)
            .then(loaded => { if (!cancelled) setIndex(loaded); })
            .catch(() => { if (!cancelled) setFailed(true); });
        return () => { cancelled = true; };
    }, [language, attempt]);

    const topic = index?.topics.get(topicId);
    const sourceUrl = hadithSourceUrl(language);
    const searching = query.trim().length > 1;

    const rows = useMemo<Row[]>(() => {
        if (!index) return [];
        const hadiths = topicId ? index.byTopic.get(topicId) ?? [] : index.hadiths;
        if (searching) return hadithRows(searchHadiths(hadiths, query));
        if (!topicId) {
            return (index.children.get(0) ?? []).flatMap(root => [
                { kind: 'heading' as const, key: `heading-${root.id}`, title: root.title },
                ...topicRows(index.children.get(root.id) ?? []),
            ]);
        }
        const subtopics = index.children.get(topicId) ?? [];
        if (subtopics.length === 0) return hadithRows(hadiths);
        return [...topicRows(subtopics), { kind: 'heading', key: 'all', title: t('hadiths.all') }, ...hadithRows(hadiths)];
    }, [index, topicId, searching, query, t]);

    const remember = useCallback((offset: number) => {
        places.set(topicId, { query, offset, rows: seenRows.current });
    }, [topicId, query]);

    const changeQuery = (text: string) => {
        restored.current = true;
        setQuery(text);
        places.set(topicId, { query: text, offset: 0, rows: ROWS_AT_ONCE });
        listRef.current?.scrollToOffset({ offset: 0, animated: false });
    };

    const restorePlace = () => {
        if (restored.current || rows.length === 0) return;
        restored.current = true;
        listRef.current?.scrollToOffset({ offset: place!.offset, animated: false });
    };

    const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: { index: number | null }[] }) => {
        const last = viewableItems[viewableItems.length - 1]?.index;
        if (last != null) seenRows.current = last + ROWS_AT_ONCE;
    }).current;

    const firstTopicKey = rows.find(row => row.kind === 'topic')?.key;
    const firstHadithKey = rows.find(row => row.kind === 'hadith')?.key;

    const renderRow = ({ item }: { item: Row }) => {
        if (item.kind === 'heading') return <RuledHeading title={item.title} />;
        const isTopic = item.kind === 'topic';
        return (
            <TouchableOpacity
                ref={item.key === firstTopicKey ? guideTarget('hadiths-topic')
                    : item.key === firstHadithKey ? guideTarget('hadiths-hadith') : undefined}
                style={[
                    common.listRow,
                    !isTopic && styles.hadithRow,
                    common.listCardCell,
                    item.first && common.listCardCellFirst,
                    item.last && common.listCardCellLast,
                ]}
                onPress={() => (isTopic
                    ? navigation.navigate('Hadiths', { topicId: item.topic.id })
                    : navigation.navigate('Hadith', { hadithNumber: item.hadith.id }))}
                activeOpacity={0.6}
                accessibilityRole="link"
                {...screenLinkProps}
            >
                {isTopic ? (
                    <>
                        <Text style={[common.textStrong, common.flex1, styles.topicTitle]}>{item.topic.title}</Text>
                        <Text style={[common.smallText, styles.count]}>{item.topic.count}</Text>
                        <ChevronRight size={16} color={theme.accent} />
                    </>
                ) : (
                    <>
                        <View style={[common.diamondMark, styles.mark]} />
                        <Text style={[common.mealText, common.flex1]} numberOfLines={4}>{item.hadith.title}</Text>
                    </>
                )}
            </TouchableOpacity>
        );
    };

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={topic?.title ?? t('hadiths.title')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />
            {failed ? (
                <ErrorView text={t('hadiths.loadError')} retryText={t('hadiths.retry')} onRetry={() => setAttempt(n => n + 1)} />
            ) : !index ? (
                <LoadingView />
            ) : (
                <>
                    <View ref={guideTarget('hadiths-search')} collapsable={false} style={styles.search}>
                        <SearchInput
                            icon
                            value={query}
                            onChangeText={changeQuery}
                            onClear={() => changeQuery('')}
                            placeholder={t('hadiths.search')}
                            autoCorrect={false}
                        />
                    </View>
                    <FlatList
                        ref={listRef}
                        style={common.flex1}
                        contentContainerStyle={styles.content}
                        data={rows}
                        keyExtractor={(row: Row) => row.key}
                        renderItem={renderRow}
                        // The rows down to the remembered place have to be there before it can be scrolled to
                        initialNumToRender={place?.rows ?? ROWS_AT_ONCE}
                        onContentSizeChange={restorePlace}
                        onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
                            if (restored.current) remember(event.nativeEvent.contentOffset.y);
                        }}
                        scrollEventThrottle={100}
                        onViewableItemsChanged={onViewableItemsChanged}
                        keyboardShouldPersistTaps="handled"
                        ListFooterComponent={topicId || searching ? null : (
                            <Text
                                style={[common.smallText, styles.credit]}
                                onPress={() => Linking.openURL(sourceUrl)}
                                accessibilityRole="link"
                                {...externalLinkProps(sourceUrl)}
                            >
                                {t('hadiths.source', { name: HADITH_SOURCE_NAME })}
                            </Text>
                        )}
                        ListEmptyComponent={<Text style={[common.subtitle, common.textCenter, common.pLg]}>{t('hadiths.noResults')}</Text>}
                    />
                </>
            )}
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    // The same column as the hadith page, so wide screens don't stretch the rows
    search: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: SPACING.md, paddingTop: SPACING.md },
    content: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: SPACING.md, paddingBottom: SPACING.xl },
    credit: { textAlign: 'center', paddingTop: SPACING.xl },
    topicTitle: { lineHeight: LINE_HEIGHTS.medium },
    // A column of its own, so the counts line up down the list
    count: { minWidth: 36, textAlign: 'right', fontVariant: ['tabular-nums'] },
    hadithRow: { alignItems: 'flex-start', gap: SPACING.md, paddingVertical: SPACING.md },
    // Where each hadith starts, level with the middle of its first line
    mark: { borderColor: theme.accent, marginTop: (common.mealText.lineHeight - common.diamondMark.height) / 2 },
});
