import React from 'react';
import { StyleProp, TouchableOpacity, ViewStyle } from 'react-native';
import { Repeat } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { useRepeatSheet } from '@/contexts/RepeatSheetContext';
import { Verse as VerseType } from '@/types';

interface VerseRepeatButtonProps {
    verse: VerseType;
    /** The surah's verse count, when known */
    verseCount?: number;
    /** The verse's own action button style */
    style: StyleProp<ViewStyle>;
}

/** Verse action that opens the repeat sheet on this verse; gilded while the verse is inside the running repeat range. */
export const VerseRepeatButton: React.FC<VerseRepeatButtonProps> = ({ verse, verseCount, style }) => {
    const { theme } = useTheme();
    const { t } = useTranslation();
    const { openRepeatSheet } = useRepeatSheet();
    const { repeatSession } = useGlobalAudio();
    const inSession = !!repeatSession && repeatSession.surah === verse.surahNumber
        && verse.number >= repeatSession.plan.start && verse.number <= repeatSession.plan.end;

    return (
        <TouchableOpacity
            style={style}
            onPress={() => openRepeatSheet(verse.surahNumber, verse.number, verseCount)}
            accessibilityRole="button"
            accessibilityLabel={t('repeat.open')}
        >
            <Repeat size={17} color={inSession ? theme.accent : theme.iconPrimary} />
        </TouchableOpacity>
    );
};
