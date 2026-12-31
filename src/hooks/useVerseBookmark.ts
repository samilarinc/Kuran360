import { useState } from 'react';
import { Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useVerseBookmarks } from '@/contexts/UserDataContext';
import { getSurahNameByNumber } from '@/utils/surahName';

/** Asks before something is lost */
const confirmAction = (title: string, message: string, confirmLabel: string, cancelLabel: string, onConfirm: () => void) => {
    Alert.alert(title, message, [
        { text: cancelLabel, style: 'cancel' },
        { text: confirmLabel, style: 'destructive', onPress: onConfirm },
    ]);
};

/**
 * A verse's bookmark and note for the verse card: toggling the bookmark (asking first when a note would go with it)
 * and the note sheet's state. `verseText` is kept with a new bookmark for the saved list.
 */
export const useVerseBookmark = (surahNumber: number, verseNumber: number, verseText: string) => {
    const { t } = useTranslation();
    const { getBookmark, addBookmark, removeBookmark, updateBookmarkNote } = useVerseBookmarks();
    const [noteOpen, setNoteOpen] = useState(false);
    const bookmark = getBookmark(surahNumber, verseNumber);
    const surahName = getSurahNameByNumber(t, surahNumber);

    const toggleBookmark = () => {
        if (!bookmark) {
            void addBookmark(surahNumber, verseNumber, surahName, verseText);
            return;
        }
        if (!bookmark.note) {
            void removeBookmark(bookmark.id);
            return;
        }
        confirmAction(
            t('bookmarks.removeWithNoteTitle'),
            t('bookmarks.removeWithNoteMessage'),
            t('bookmarks.remove'),
            t('noteSheet.cancel'),
            () => removeBookmark(bookmark.id),
        );
    };

    const saveNote = (note: string) => {
        setNoteOpen(false);
        void updateBookmarkNote(surahNumber, verseNumber, note, { surahName, verseText });
    };

    const deleteNote = () => {
        setNoteOpen(false);
        void updateBookmarkNote(surahNumber, verseNumber, '');
    };

    return {
        bookmarked: !!bookmark,
        note: bookmark?.note ?? '',
        reference: t('bookmarks.reference', { surah: surahName, verse: verseNumber }),
        toggleBookmark,
        noteOpen,
        openNote: () => setNoteOpen(true),
        closeNote: () => setNoteOpen(false),
        saveNote,
        deleteNote,
    };
};
