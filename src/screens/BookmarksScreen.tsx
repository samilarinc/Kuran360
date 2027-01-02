import React, { useMemo, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScrollView } from '@/components/Scrollable';
import { useTranslation } from 'react-i18next';
import { Bookmark as BookmarkIcon, NotebookPen, Trash2 } from 'lucide-react-native';
import { AppHeader } from '@/components/AppHeader';
import { NoteSheet } from '@/components/NoteSheet';
import { RowIconButton } from '@/components/RowIconButton';
import { ChoiceWord } from '@/components/ChoiceWord';
import { SearchInput } from '@/components/SearchInput';
import { UndoSnackbar } from '@/components/UndoSnackbar';
import { VerseNote } from '@/components/VerseNote';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useUserData } from '@/contexts/UserDataContext';
import { Bookmark } from '@/types';
import { BookmarkSort, filterBookmarks, groupBySurah, sortBookmarks } from '@/utils/bookmarks';
import { getSurahNameByNumber } from '@/utils/surahName';
import { createStyles } from './BookmarksScreen.styles';
import { screenLinkProps } from '@/navigation/webLinks';
import { guideTarget } from '@/services/guide';

const SORTS: { id: BookmarkSort; labelKey: string }[] = [
    { id: 'mushaf', labelKey: 'bookmarks.sortMushaf' },
    { id: 'newest', labelKey: 'bookmarks.sortNewest' },
];

/** Saved verses with their notes: search, Mushaf order (by surah) or newest first, all or only the noted ones. */
export const BookmarksScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { goToSurahVerse } = useNavigationHelpers();
    const { bookmarks, removeBookmark, restoreBookmark, updateBookmarkNote } = useUserData();

    const [search, setSearch] = useState('');
    const [sort, setSort] = useState<BookmarkSort>('mushaf');
    const [notedOnly, setNotedOnly] = useState(false);
    const [editing, setEditing] = useState<Bookmark | null>(null);
    // The last removed bookmark, offered back for a few seconds
    const [removed, setRemoved] = useState<{ bookmark: Bookmark; at: number } | null>(null);

    const surahNameOf = useMemo(() => {
        const names = new Map<number, string>();
        return (surahNumber: number) => {
            if (!names.has(surahNumber)) names.set(surahNumber, getSurahNameByNumber(t, surahNumber));
            return names.get(surahNumber)!;
        };
    }, [t]);

    const notedCount = bookmarks.filter(b => b.note).length;
    const shown = useMemo(
        () => filterBookmarks(bookmarks, search, notedOnly, surahNameOf),
        [bookmarks, search, notedOnly, surahNameOf],
    );

    const handleRemove = (bookmark: Bookmark) => {
        void removeBookmark(bookmark.id);
        setRemoved({ bookmark, at: Date.now() });
    };

    const handleUndo = () => {
        if (removed) void restoreBookmark(removed.bookmark);
        setRemoved(null);
    };

    const renderRow = (bookmark: Bookmark, isLast: boolean, inSurahGroup: boolean, guided: boolean) => {
        const reference = t('bookmarks.reference', { surah: surahNameOf(bookmark.surahNumber), verse: bookmark.verseNumber });
        return (
            <View key={`${bookmark.surahNumber}:${bookmark.verseNumber}`} style={[styles.row, !isLast && styles.rowDivider]}>
                <TouchableOpacity
                    style={styles.rowMain}
                    onPress={() => goToSurahVerse(bookmark.surahNumber, bookmark.verseNumber - 1)}
                    {...screenLinkProps}
                    activeOpacity={0.6}
                    accessibilityRole="button"
                    accessibilityLabel={reference}
                    accessibilityHint={t('bookmarks.openHint')}
                >
                    <Text style={styles.rowTitle}>
                        {inSurahGroup ? t('bookmarks.verseNumber', { verse: bookmark.verseNumber }) : reference}
                    </Text>
                    {!!bookmark.verseText && (
                        <Text style={styles.snippet} numberOfLines={2}>{bookmark.verseText}</Text>
                    )}
                    {!!bookmark.note && <VerseNote note={bookmark.note} numberOfLines={2} style={styles.note} />}
                </TouchableOpacity>
                <View ref={guided ? guideTarget('bookmarks-actions') : undefined} collapsable={guided ? false : undefined} style={styles.rowActions}>
                    <RowIconButton
                        icon={NotebookPen}
                        onPress={() => setEditing(bookmark)}
                        accessibilityLabel={t(bookmark.note ? 'noteSheet.editLabel' : 'noteSheet.addLabel')}
                        color={bookmark.note ? theme.accent : undefined}
                    />
                    <RowIconButton
                        icon={Trash2}
                        onPress={() => handleRemove(bookmark)}
                        accessibilityLabel={t('bookmarks.remove')}
                        color={theme.error}
                    />
                </View>
            </View>
        );
    };

    const renderList = () => {
        if (shown.length === 0) {
            return (
                <Text style={[common.emptyStateText, styles.noResults]}>
                    {notedOnly && !search.trim() ? t('bookmarks.noNotes') : t('bookmarks.noResults')}
                </Text>
            );
        }
        if (sort === 'newest') {
            const items = sortBookmarks(shown, 'newest');
            return <View style={common.groupCard}>{items.map((b, i) => renderRow(b, i === items.length - 1, false, i === 0))}</View>;
        }
        return groupBySurah(shown).map((group, groupIndex) => (
            <View key={group.surahNumber}>
                <Text style={common.groupLabel}>
                    {t('bookmarks.surahGroup', { number: group.surahNumber, surah: surahNameOf(group.surahNumber) })}
                </Text>
                <View style={common.groupCard}>
                    {group.items.map((b, i) => renderRow(b, i === group.items.length - 1, true, groupIndex === 0 && i === 0))}
                </View>
            </View>
        ));
    };

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.bookmarks')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />

            {bookmarks.length === 0 ? (
                <View style={common.emptyState}>
                    <View style={styles.emptyIcon}>
                        <BookmarkIcon size={26} color={theme.accent} />
                    </View>
                    <Text style={styles.emptyTitle}>{t('bookmarks.emptyTitle')}</Text>
                    <Text style={styles.emptyText}>{t('bookmarks.emptyText')}</Text>
                </View>
            ) : (
                <ScrollView keepPlace="visit" style={common.flex1} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
                    <SearchInput
                        value={search}
                        onChangeText={setSearch}
                        onClear={() => setSearch('')}
                        placeholder={t('bookmarks.searchPlaceholder')}
                        icon
                        autoCorrect={false}
                        returnKeyType="search"
                    />

                    <View ref={guideTarget('bookmarks-sort')} collapsable={false} style={common.segmented} accessibilityRole="tablist">
                        {SORTS.map(({ id, labelKey }) => {
                            const active = sort === id;
                            return (
                                <TouchableOpacity
                                    key={id}
                                    style={[common.segment, active && common.segmentActive]}
                                    onPress={() => setSort(id)}
                                    activeOpacity={0.8}
                                    accessibilityRole="tab"
                                    accessibilityState={{ selected: active }}
                                >
                                    <Text style={[common.segmentText, active && common.segmentTextActive]} numberOfLines={1}>
                                        {t(labelKey)}
                                    </Text>
                                    {active && <View style={common.segmentGilding} />}
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    <View style={styles.filterRow}>
                        <Text style={styles.count}>{t('bookmarks.count', { count: bookmarks.length })}</Text>
                        <View ref={guideTarget('bookmarks-filter')} collapsable={false} style={common.choices} accessibilityRole="radiogroup">
                            <ChoiceWord label={t('bookmarks.filterAll')} selected={!notedOnly} onPress={() => setNotedOnly(false)} />
                            <ChoiceWord
                                label={t('bookmarks.filterNoted', { count: notedCount })}
                                selected={notedOnly}
                                onPress={() => setNotedOnly(true)}
                            />
                        </View>
                    </View>

                    {renderList()}
                </ScrollView>
            )}

            {editing && (
                <NoteSheet
                    visible
                    title={t('bookmarks.reference', { surah: surahNameOf(editing.surahNumber), verse: editing.verseNumber })}
                    initialNote={editing.note ?? ''}
                    onSave={note => {
                        void updateBookmarkNote(editing.surahNumber, editing.verseNumber, note);
                        setEditing(null);
                    }}
                    onDelete={() => {
                        void updateBookmarkNote(editing.surahNumber, editing.verseNumber, '');
                        setEditing(null);
                    }}
                    onClose={() => setEditing(null)}
                />
            )}

            {removed && (
                <UndoSnackbar
                    key={removed.at}
                    message={t('bookmarks.removed')}
                    actionLabel={t('bookmarks.undo')}
                    onAction={handleUndo}
                    onTimeout={() => setRemoved(null)}
                />
            )}
        </SafeAreaView>
    );
};
