import { useCallback } from 'react';
import { Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import { MENU_TOOLS, MenuTool, MenuToolId, PASSAGE_TOOL, parsePassageToolId } from '@/data/menuTools';
import { getPassageName, getRangeLabel } from '@/data/myVersesPresets';
import { useMenuShortcuts } from '@/hooks/useMenuShortcuts';
import { MAX_SHORTCUTS } from '@/services/menuShortcuts';
import { useMyVerses } from '@/services/myVerses';
import { myVersesId } from '@/services/myVersesMerge';

export interface ShortcutTool extends Omit<MenuTool, 'titleKey'> {
    title: string;
}

/** What a shortcut shows and opens: a tool of the menus, or a My Verses passage under the user's name for it */
export const useShortcutTool = () => {
    const { t } = useTranslation();
    const own = useMyVerses();
    return useCallback((id: MenuToolId): ShortcutTool => {
        const range = parsePassageToolId(id);
        if (!range) return { ...MENU_TOOLS[id], title: t(MENU_TOOLS[id].titleKey) };
        const entry = own.find(e => myVersesId(e) === myVersesId(range));
        return {
            ...PASSAGE_TOOL,
            title: getPassageName(t, entry ?? range) ?? getRangeLabel(t, range),
            params: { surahNumber: range.surah, verseNumber: range.from, toVerse: range.to },
        };
    }, [own, t]);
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
