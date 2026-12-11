import { Library, NotebookPen, Repeat } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Verse } from '@/types';
import { useSettings } from '@/contexts/SettingsContext';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { useRepeatSheet } from '@/contexts/RepeatSheetContext';
import { useVerseBookmark } from '@/hooks/useVerseBookmark';
import type { VerseAction } from '@/components/VerseActionsSheet';

interface VerseActionsOptions {
    verse: Verse;
    /** Bookmark and note */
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
    const { repeatSession } = useGlobalAudio();
    const { openRepeatSheet } = useRepeatSheet();
    const inRepeat = !!repeatSession && repeatSession.surah === verse.surahNumber
        && verse.number >= repeatSession.plan.start && verse.number <= repeatSession.plan.end;

    const more: VerseAction[] = [
        ...(canSave ? [{
            key: 'note', icon: NotebookPen, active: !!saved.note,
            label: t(saved.note ? 'noteSheet.editLabel' : 'noteSheet.addLabel'), onPress: saved.openNote,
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
