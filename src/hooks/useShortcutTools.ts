import { useCallback } from 'react';
import { Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { useUserData } from '@/contexts/UserDataContext';
import {
    MENU_TOOLS, MenuTool, MenuToolId, PASSAGE_TOOL, parsePassageToolId, parseVerseToolId, READING_PLACE_TOOL, RESUME_TOOL_ID,
} from '@/data/menuTools';
import { getPassageName, getRangeLabel } from '@/data/myVersesPresets';
import { useMenuShortcuts } from '@/hooks/useMenuShortcuts';
import { MAX_SHORTCUTS } from '@/services/menuShortcuts';
import { useMyVerses } from '@/services/myVerses';
import { myVersesId } from '@/services/myVersesMerge';
import { getSurahNameByNumber } from '@/utils/surahName';

export interface ShortcutTool extends Omit<MenuTool, 'titleKey'> {
    title: string;
    /** Opens it instead of `screen`: a verse needs its surah loaded first */
    open?: () => void;
}

/** What a shortcut shows and opens: a tool of the menus, or a My Verses passage under the user's name for it, or a last-read place */
export const useShortcutTool = () => {
    const { t } = useTranslation();
    const own = useMyVerses();
    const { lastRead } = useUserData();
    const { goToSurahVerse } = useNavigationHelpers();
    return useCallback((id: MenuToolId): ShortcutTool => {
        if (id === RESUME_TOOL_ID) {
            const last = lastRead[0];
            const title = t('shortcuts.resume');
            // Nothing read yet: the surah list
            if (!last) return { ...READING_PLACE_TOOL, title, screen: 'Home' };
            return { ...READING_PLACE_TOOL, title, open: () => goToSurahVerse(last.surahNumber, last.verseNumber - 1) };
        }
        const place = parseVerseToolId(id);
        if (place) {
            return {
                ...READING_PLACE_TOOL,
                title: `${getSurahNameByNumber(t, place.surah)} ${place.verse}`,
                open: () => goToSurahVerse(place.surah, place.verse - 1),
            };
        }
        const range = parsePassageToolId(id);
        if (!range) return { ...MENU_TOOLS[id], title: t(MENU_TOOLS[id].titleKey) };
        const entry = own.find(e => myVersesId(e) === myVersesId(range));
        return {
            ...PASSAGE_TOOL,
            title: getPassageName(t, entry ?? range) ?? getRangeLabel(t, range),
            params: { surahNumber: range.surah, verseNumber: range.from, toVerse: range.to },
        };
    }, [own, lastRead, goToSurahVerse, t]);
};

/** Pinning from outside the shortcuts sheet: at once, or after asking (a long press) */
export const useShortcutPin = () => {
    const { t } = useTranslation();
    const { isPinned, isFull, toggle } = useMenuShortcuts();

    const togglePin = (id: MenuToolId, title: string) => {
        if (!isPinned(id) && isFull) Alert.alert(title, t('shortcuts.full', { count: MAX_SHORTCUTS }));
        else toggle(id);
    };

    const askPin = (id: MenuToolId, title: string) => {
        const pinned = isPinned(id);
        if (!pinned && isFull) {
            togglePin(id, title);
            return;
        }
        Alert.alert(title, pinned ? t('shortcuts.unpinMessage') : t('shortcuts.pinMessage'), [
            { text: t('shortcuts.cancel'), style: 'cancel' },
            { text: pinned ? t('shortcuts.unpin') : t('shortcuts.pin'), onPress: () => togglePin(id, title) },
        ]);
    };

    return { isPinned, togglePin, askPin };
};
