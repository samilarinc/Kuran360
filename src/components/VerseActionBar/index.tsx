import React from 'react';
import { LayoutChangeEvent, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Bookmark, BookOpenText, Play, Square, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { NoteSheet } from '@/components/NoteSheet';
import type { VerseAction } from '@/components/VerseActionsSheet';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useVerseActions } from '@/hooks/useVerseActions';
import { FONT_SIZES, SPACING, Theme, TOUCH } from '@/theme';
import { Verse } from '@/types';

const COLUMNS = 4;

interface VerseActionBarProps {
    verse: Verse;
    playing: boolean;
    /** Reads on from the verse, or stops it while it plays */
    onPlay: () => void;
    onClose: () => void;
    navigation: any;
    onLayout?: (event: LayoutChangeEvent) => void;
}

/**
 * What can be done with the verse tapped on the page, in the page bar's place: every action with its name, one tap
 * away, while the page stays in view above it.
 */
export const VerseActionBar: React.FC<VerseActionBarProps> = ({ verse, playing, onPlay, onClose, navigation, onLayout }) => {
    const { theme } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { saved, more } = useVerseActions({ verse, canSave: true, showMemorization: true, navigation });

    const actions: VerseAction[] = [
        { key: 'play', icon: playing ? Square : Play, label: t(playing ? 'audioBar.stop' : 'verseActions.playFromHere'), onPress: onPlay },
        {
            key: 'tafsir', icon: BookOpenText, label: t('tafsir.open'),
            onPress: () => navigation.navigate('Tafsir', { surahNumber: verse.surahNumber, verseNumber: verse.number }),
        },
        ...more.filter(action => action.key === 'note'),
        {
            key: 'bookmark', icon: Bookmark, active: saved.bookmarked,
            label: t(saved.bookmarked ? 'bookmarks.unsave' : 'bookmarks.save'), onPress: saved.toggleBookmark,
        },
        ...more.filter(action => action.key !== 'note'),
    ];

    return (
        <View style={styles.bar} onLayout={onLayout}>
            <View style={styles.column}>
                <View style={styles.heading}>
                    <Text style={styles.reference} numberOfLines={1}>{saved.reference}</Text>
                    <TouchableOpacity style={styles.close} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('verseActions.close')}>
                        <X size={20} color={theme.textSecondary} />
                    </TouchableOpacity>
                </View>
                <View style={styles.grid}>
                    {actions.map(({ key, icon: Icon, label, active, onPress }) => (
                        <TouchableOpacity key={key} style={styles.action} onPress={onPress} activeOpacity={0.6} accessibilityRole="button" accessibilityLabel={label}>
                            <Icon size={22} color={active ? theme.accent : theme.iconPrimary} />
                            <Text style={styles.label} numberOfLines={2}>{label}</Text>
                        </TouchableOpacity>
                    ))}
                </View>
            </View>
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
        </View>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    bar: {
        backgroundColor: theme.cardBackground,
        borderTopWidth: 2,
        borderTopColor: theme.accent,
    },
    column: {
        width: '100%',
        maxWidth: 560,
        alignSelf: 'center',
        paddingHorizontal: SPACING.sm,
        paddingBottom: SPACING.sm,
    },
    heading: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingLeft: SPACING.sm,
    },
    reference: {
        flex: 1,
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        color: theme.text,
        fontVariant: ['tabular-nums'],
    },
    close: {
        width: TOUCH.min,
        height: TOUCH.min,
        alignItems: 'center',
        justifyContent: 'center',
    },
    grid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
    },
    action: {
        width: `${100 / COLUMNS}%`,
        minHeight: 64,
        alignItems: 'center',
        gap: SPACING.xs,
        paddingTop: SPACING.xs,
        paddingHorizontal: 2,
    },
    label: {
        fontSize: 12,
        lineHeight: 15,
        color: theme.text,
        textAlign: 'center',
    },
});
