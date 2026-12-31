import React, { useMemo } from 'react';
import { Text } from 'react-native';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useTajweedSpans } from '@/services/tajweed';
import { getSpacedArabicText } from '@/utils/arabicText';
import { getTajweedRuns, hasDivineName, TajweedRun } from '@/utils/tajweed';
import type { Verse } from '@/types';

type VerseText = Pick<Verse, 'surahNumber' | 'number' | 'arabicText' | 'wordTranslations'>;

/**
 * The colored runs of each part of the verse shown on screen (its words, or the whole spaced line): the name Allah,
 * and the tajweed groups when colored tajweed is on and its data is there. Null when nothing is colored.
 */
export const useTajweedRuns = (verse: VerseText, parts: string[]): TajweedRun[][] | null => {
    const { settings } = useSettings();
    const spans = useTajweedSpans(verse.surahNumber, verse.number, settings.tajweedColors);
    const key = parts.join('\u0000');
    return useMemo(
        () => (spans || hasDivineName(verse.arabicText) ? getTajweedRuns(verse.arabicText, parts, spans ?? []) : null),
        // parts is a new array on every render; its joined text is what matters
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [spans, verse.arabicText, key],
    );
};

/**
 * Text children: the runs, each in its group's color. Place inside a Text that sets the font. `plain` drops the
 * colors but keeps the same spans, so a word that turns plain (hovered, recited) keeps its exact width.
 */
export const TajweedRuns: React.FC<{ runs: TajweedRun[]; plain?: boolean }> = ({ runs, plain }) => {
    const { theme } = useTheme();
    return (
        <>
            {runs.map((run, index) => (
                <Text key={index} style={run.group && !plain ? { color: run.group === 'divineName' ? theme.divineName : theme.tajweedColors[run.group] } : undefined}>
                    {run.text}
                </Text>
            ))}
        </>
    );
};

/** The verse's spaced Arabic line as Text children, with the name Allah and, when on, the tajweed in color. */
export const TajweedVerseText: React.FC<{ verse: VerseText }> = React.memo(({ verse }) => {
    const text = getSpacedArabicText(verse);
    const runs = useTajweedRuns(verse, [text]);
    return runs ? <TajweedRuns runs={runs[0]} /> : <>{text}</>;
});
TajweedVerseText.displayName = 'TajweedVerseText';
