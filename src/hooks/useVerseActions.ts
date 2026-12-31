import { BookMarked, Library, NotebookPen, Repeat } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Verse } from '@/types';
import { useSettings } from '@/contexts/SettingsContext';
import { useAudioSelector, type useGlobalAudio } from '@/contexts/AudioContext';
import { useRepeatSheet } from '@/contexts/RepeatSheetContext';
import { useMyVersesSheet } from '@/contexts/MyVersesSheetContext';
import { useVerseBookmark } from '@/hooks/useVerseBookmark';
import { removeMyVerses, useMyVerses } from '@/services/myVerses';
import type { VerseAction } from '@/components/VerseActionsSheet';

const selectRepeat = (audio: ReturnType<typeof useGlobalAudio>) => audio.repeatSession;

interface VerseActionsOptions {
    verse: Verse;
    /** Bookmark, note and My Verses */
    canSave: boolean;
    /** The verse repeat */
    showMemorization: boolean;
    /** For the all translations and tafsir screens; left out, those actions are too */
    navigation?: any;
    /** The repeat sheet's last selectable verse; looked up when left out */
    surahVerseCount?: number;
}

/**
 * A verse's actions, shared by the verse card and its right-click menu: the bookmark (`saved`, whose note sheet the
 * caller shows) and the less used actions behind the card's "more" button (`more`).
 */
export const useVerseActions = ({ verse, canSave, showMemorization, navigation, surahVerseCount }: VerseActionsOptions) => {
    const { t } = useTranslation();
    const { settings } = useSettings();
    const saved = useVerseBookmark(
        verse.surahNumber,
        verse.number,
        verse.allTranslations?.[settings.favoriteTranslation] || verse.translation || verse.arabicText,
    );
    const repeatSession = useAudioSelector(selectRepeat);
    const { openRepeatSheet } = useRepeatSheet();
    const { openMyVersesSheet } = useMyVersesSheet();
    const inRepeat = !!repeatSession && repeatSession.surah === verse.surahNumber
        && verse.number >= repeatSession.plan.start && verse.number <= repeatSession.plan.end;

    const range = { surah: verse.surahNumber, from: verse.number, to: verse.number };
    const inMyVerses = useMyVerses().some(e => e.surah === range.surah && e.from === range.from && e.to === range.to);

    const more: VerseAction[] = [
        ...(canSave ? [{
            key: 'note', icon: NotebookPen, active: !!saved.note,
            label: t(saved.note ? 'noteSheet.editLabel' : 'noteSheet.addLabel'), onPress: saved.openNote,
        }] : []),
        ...(canSave ? [{
            key: 'myVerses', icon: BookMarked, active: inMyVerses,
            label: t(inMyVerses ? 'myVerses.removeVerse' : 'myVerses.addVerse'),
            onPress: () => { if (inMyVerses) void removeMyVerses(range); else openMyVersesSheet(range.surah, range.from); },
        }] : []),
        ...(showMemorization ? [{
            key: 'repeat', icon: Repeat, active: inRepeat,
            label: t('repeat.open'), onPress: () => openRepeatSheet(verse.surahNumber, verse.number, surahVerseCount),
        }] : []),
        ...(navigation ? [{
            key: 'translations', icon: Library,
            label: t('verseActions.allTranslations'), onPress: () => navigation.navigate('AllTranslations', { verse }),
        }] : []),
    ];

    return { saved, inRepeat, more };
};
