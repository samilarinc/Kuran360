import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { Bookmark, BookOpenText, Copy, Link, Play, Square } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Verse } from '@/types';
import { useSettings } from '@/contexts/SettingsContext';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { useVerseActions } from '@/hooks/useVerseActions';
import { getSpacedArabicText } from '@/utils/arabicText';
import { absoluteUrl, captureNavigation, copyToClipboard, keepNativeContextMenu } from '@/navigation/webLinks';
import { ContextMenu, ContextMenuAnchor, ContextMenuItem } from '../ContextMenu';
import { NoteSheet } from '../NoteSheet';

export interface VerseContextMenuOptions {
    /** Reading on from the verse; left out where the screen doesn't recite */
    onPlay?: (verse: Verse) => void;
    isPlaying?: (verse: Verse) => boolean;
    /** For the tafsir and all translations screens */
    navigation?: any;
    canSave?: boolean;
    showMemorization?: boolean;
    surahVerseCount?: number;
    /** The translation copied with the verse; the favorite when left out */
    translation?: string;
}

interface VerseContextMenuProps extends VerseContextMenuOptions {
    verse: Verse;
    anchor: ContextMenuAnchor;
    /** The menu and any note sheet it opened are closed */
    onDone: () => void;
}

/** A verse's actions at the pointer: the verse card's own (play, save, tafsir, note, repeat, translations) and copying */
const VerseContextMenu: React.FC<VerseContextMenuProps> = ({
    verse, anchor, onDone, onPlay, isPlaying, navigation, canSave = true, showMemorization = true, surahVerseCount, translation,
}) => {
    const { t } = useTranslation();
    const { settings } = useSettings();
    const { goToSurahVerse } = useNavigationHelpers();
    const { saved, more } = useVerseActions({ verse, canSave, showMemorization, navigation, surahVerseCount });
    const [menuOpen, setMenuOpen] = useState(true);

    useEffect(() => {
        if (!menuOpen && !saved.noteOpen) onDone();
    }, [menuOpen, saved.noteOpen, onDone]);

    const playing = !!isPlaying?.(verse);
    const translationText = verse.allTranslations?.[translation ?? settings.favoriteTranslation] || verse.translation;
    // The verse's own address in its surah, found the way a right click on a link finds one
    const verseUrl = Platform.OS === 'web' ? captureNavigation(() => goToSurahVerse(verse.surahNumber, verse.number - 1)) : null;

    const listen: ContextMenuItem[] = onPlay ? [{
        key: 'play', icon: playing ? Square : Play,
        label: t(playing ? 'audioBar.stop' : 'verseActions.playFromHere'), onPress: () => onPlay(verse),
    }] : [];
    const read: ContextMenuItem[] = [
        ...(canSave ? [{
            key: 'bookmark', icon: Bookmark, active: saved.bookmarked,
            label: t(saved.bookmarked ? 'bookmarks.unsave' : 'bookmarks.save'), onPress: saved.toggleBookmark,
        }] : []),
        ...(navigation ? [{
            key: 'tafsir', icon: BookOpenText,
            label: t('tafsir.open'), onPress: () => navigation.navigate('Tafsir', { surahNumber: verse.surahNumber, verseNumber: verse.number }),
        }] : []),
        ...more,
    ];
    const copy: ContextMenuItem[] = [
        {
            key: 'copy', icon: Copy, label: t('verseActions.copy'),
            onPress: () => copyToClipboard([getSpacedArabicText(verse), translationText, saved.reference].filter(Boolean).join('\n\n')),
        },
        ...(verseUrl ? [{
            key: 'copyLink', icon: Link, label: t('contextMenu.copyLink'), onPress: () => copyToClipboard(absoluteUrl(verseUrl)),
        }] : []),
    ];
    // Listening, then keeping and reading on, then copying: a hairline between the groups
    const items = [listen, read, copy].flatMap(group => group.map((item, index) => (index === 0 ? { ...item, separatorBefore: true } : item)));

    return (
        <>
            <ContextMenu anchor={menuOpen ? anchor : null} title={saved.reference} items={items} onClose={() => setMenuOpen(false)} />
            {saved.noteOpen && (
                <NoteSheet
                    visible
                    title={saved.reference}
                    initialNote={saved.note}
                    onSave={saved.saveNote}
                    onDelete={saved.deleteNote}
                    onClose={saved.closeNote}
                />
            )}
        </>
    );
};

/**
 * Web: right-clicking a verse opens its menu. Spread `bind(verse)` on the verse's element and render `element` once;
 * elsewhere, and on selected text, the browser keeps its own menu.
 */
export const useVerseContextMenu = (options: VerseContextMenuOptions) => {
    const [target, setTarget] = useState<{ verse: Verse; anchor: ContextMenuAnchor; id: number } | null>(null);
    const openCount = useRef(0);

    const bind = useCallback((verse: Verse): object => {
        if (Platform.OS !== 'web') return {};
        return {
            onContextMenu: (event: any) => {
                if (event.defaultPrevented || keepNativeContextMenu(event.nativeEvent)) return;
                event.preventDefault();
                const { clientX, clientY } = event.nativeEvent;
                setTarget({ verse, anchor: { x: clientX, y: clientY }, id: ++openCount.current });
            },
        };
    }, []);
    const onDone = useCallback(() => setTarget(null), []);

    const element = target
        ? <VerseContextMenu key={target.id} {...options} verse={target.verse} anchor={target.anchor} onDone={onDone} />
        : null;
    return { bind, element };
};
