import React, { useMemo, useRef, useState } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react-native';
import { AppHeader } from '@/components/AppHeader';
import { RuledHeading } from '@/components/RuledHeading';
import { ScrollView } from '@/components/Scrollable';
import { SearchInput } from '@/components/SearchInput';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { getRangeLabel } from '@/data/myVersesPresets';
import {
    DUA_PEOPLE, DUA_PROPHETS, DUA_TOPICS, DuaGroup, duaGroupTitleKey, duaRange, duasInGroup, QURAN_DUAS, QuranDua,
} from '@/data/quranDuas';
import { screenLinkProps } from '@/navigation/webLinks';
import { LINE_HEIGHTS, SPACING, Theme } from '@/theme';
import { matchesSearch } from '@/utils/searchFold';
import { guideTarget } from '@/services/guide';

/** Where each list was left, so coming back from a dua finds the same place */
const places = new Map<DuaGroup | 'index', { query: string; offset: number }>();

const OTHERS = DUA_PEOPLE.filter(person => !DUA_PROPHETS.includes(person));

interface QuranDuasScreenProps {
    navigation: any;
    /** The person or topic to list, or every dua; the index of them when none */
    group?: DuaGroup;
}

/** The duas in the Quran: an index of topics and people, or the duas of one of them. A dua opens on its own page (QuranDuaScreen). */
export const QuranDuasScreen: React.FC<QuranDuasScreenProps> = ({ navigation, group }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const placeKey = group ?? 'index';
    const [place] = useState(() => places.get(placeKey));
    const [query, setQuery] = useState(place?.query ?? '');
    const scrollRef = useRef<any>(null);
    const restored = useRef(!place?.offset);
    const searching = query.trim().length > 1;

    const duas = useMemo(() => {
        if (group) return duasInGroup(group);
        if (!searching) return [];
        return QURAN_DUAS.filter(dua => matchesSearch(query, [
            t(`quranDuas.people.${dua.who}`),
            getRangeLabel(t, duaRange(dua)),
            t(`quranDuas.items.${dua.id}`),
            ...dua.topics.map(topic => t(`quranDuas.topics.${topic}`)),
        ]));
    }, [group, searching, query, t]);

    const changeQuery = (text: string) => {
        restored.current = true;
        setQuery(text);
        places.set(placeKey, { query: text, offset: 0 });
        scrollRef.current?.scrollTo({ y: 0, animated: false });
    };

    const restorePlace = () => {
        if (restored.current) return;
        restored.current = true;
        scrollRef.current?.scrollTo({ y: place!.offset, animated: false });
    };

    const cell = (index: number, count: number) => [
        common.listCardCell,
        index === 0 && common.listCardCellFirst,
        index === count - 1 && common.listCardCellLast,
    ];

    const renderGroups = (groups: DuaGroup[]) => groups.map((id, index) => {
        const inGroup = duasInGroup(id);
        return (
            <TouchableOpacity
                key={id}
                ref={id === 'all' ? guideTarget('quran-duas-all') : undefined}
                style={[common.listRow, cell(index, groups.length)]}
                // A list of one would only be a stop on the way
                onPress={() => (inGroup.length === 1
                    ? navigation.navigate('QuranDua', { duaId: inGroup[0].id })
                    : navigation.navigate('QuranDuas', { duaGroup: id }))}
                activeOpacity={0.6}
                accessibilityRole="link"
                {...screenLinkProps}
            >
                <Text style={[common.textStrong, common.flex1, styles.title]}>{t(duaGroupTitleKey(id))}</Text>
                <Text style={[common.smallText, styles.count]}>{inGroup.length}</Text>
                <ChevronRight size={16} color={theme.accent} />
            </TouchableOpacity>
        );
    });

    const renderDua = (dua: QuranDua, index: number) => {
        const reference = getRangeLabel(t, duaRange(dua));
        // On a person's own list the page title already says who
        const showWho = dua.who !== group;
        return (
            <TouchableOpacity
                key={dua.id}
                ref={index === 0 ? guideTarget('quran-duas-dua') : undefined}
                style={[common.listRow, styles.dua, cell(index, duas.length)]}
                onPress={() => navigation.navigate('QuranDua', { duaId: dua.id, duaGroup: group })}
                activeOpacity={0.6}
                accessibilityRole="link"
                {...screenLinkProps}
            >
                <View style={styles.duaHead}>
                    <Text style={[common.textStrong, common.flex1, styles.title]}>{showWho ? t(`quranDuas.people.${dua.who}`) : reference}</Text>
                    {showWho && <Text style={[common.smallText, styles.reference]}>{reference}</Text>}
                </View>
                <Text style={[common.smallText, styles.context]}>{t(`quranDuas.items.${dua.id}`)}</Text>
            </TouchableOpacity>
        );
    };

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t(group ? duaGroupTitleKey(group) : 'quranDuas.title')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />
            {!group && (
                <View ref={guideTarget('quran-duas-search')} collapsable={false} style={styles.search}>
                    <SearchInput
                        icon
                        value={query}
                        onChangeText={changeQuery}
                        onClear={() => changeQuery('')}
                        placeholder={t('quranDuas.search')}
                        autoCorrect={false}
                    />
                </View>
            )}
            <ScrollView
                ref={scrollRef}
                style={common.flex1}
                contentContainerStyle={styles.content}
                onContentSizeChange={restorePlace}
                onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
                    if (restored.current) places.set(placeKey, { query, offset: event.nativeEvent.contentOffset.y });
                }}
                scrollEventThrottle={100}
                keyboardShouldPersistTaps="handled"
            >
                {group || searching ? (
                    <>
                        {duas.map(renderDua)}
                        {duas.length === 0 && <Text style={[common.subtitle, common.textCenter, common.pLg]}>{t('quranDuas.noResults')}</Text>}
                    </>
                ) : (
                    <>
                        {renderGroups(['all'])}
                        <RuledHeading title={t('quranDuas.topicsTitle')} />
                        {renderGroups(DUA_TOPICS)}
                        <RuledHeading title={t('quranDuas.prophets')} />
                        {renderGroups(DUA_PROPHETS)}
                        <RuledHeading title={t('quranDuas.othersGroup')} />
                        {renderGroups(OTHERS)}
                    </>
                )}
            </ScrollView>
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    // The same column as the dua's page, so wide screens don't stretch the rows
    search: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: SPACING.md, paddingTop: SPACING.md },
    content: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: SPACING.md, paddingBottom: SPACING.xl },
    title: { lineHeight: LINE_HEIGHTS.medium },
    // A column of its own, so the counts line up down the list
    count: { minWidth: 36, textAlign: 'right', fontVariant: ['tabular-nums'] },
    dua: { flexDirection: 'column', alignItems: 'stretch', gap: SPACING.xs, paddingVertical: SPACING.md },
    duaHead: { flexDirection: 'row', alignItems: 'baseline', gap: SPACING.md },
    reference: { color: theme.accent },
    context: { lineHeight: LINE_HEIGHTS.small + 2 },
});
