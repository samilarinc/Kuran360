import React, { useMemo } from 'react';
import { Text } from 'react-native';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useTajweedSpans } from '@/services/tajweed';
import { getSpacedArabicText } from '@/utils/arabicText';
import { getTajweedRuns, TajweedRun } from '@/utils/tajweed';
import type { Verse } from '@/types';

type VerseText = Pick<Verse, 'surahNumber' | 'number' | 'arabicText' | 'wordTranslations'>;

/**
 * The tajweed runs of each part of the verse shown on screen (its words, or the whole spaced line), or null when
 * colored tajweed is off or its data isn't there (yet): then the plain text is shown.
 */
export const useTajweedRuns = (verse: VerseText, parts: string[]): TajweedRun[][] | null => {
    const { settings } = useSettings();
    const spans = useTajweedSpans(verse.surahNumber, verse.number, settings.tajweedColors);
    const key = parts.join('\u0000');
    return useMemo(
        () => (spans ? getTajweedRuns(verse.arabicText, parts, spans) : null),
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
                <Text key={index} style={run.group && !plain ? { color: theme.tajweedColors[run.group] } : undefined}>
                    {run.text}
                </Text>
            ))}
        </>
    );
};

/** The verse's spaced Arabic line as Text children, colored when colored tajweed is on. */
export const TajweedVerseText: React.FC<{ verse: VerseText }> = ({ verse }) => {
    const text = getSpacedArabicText(verse);
    const runs = useTajweedRuns(verse, [text]);
    return runs ? <TajweedRuns runs={runs[0]} /> : <>{text}</>;
};
