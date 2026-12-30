import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppButton } from '@/components/AppButton';
import { FlatList } from '@/components/Scrollable';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useThemedStyles } from '@/contexts/ThemeContext';
import type { VerseRange } from '@/services/myVersesMerge';
import { FONT_SIZES, SPACING, Theme } from '@/theme';
import { INFINITE_CYCLES, isInfiniteCycles, RepeatPlan } from '@/utils/repeatSequence';
import { RING_SIZE, VerseRepeatRing } from './VerseRepeatRing';

const PLAYS = [1, 3, 5, 7, 10, 20];
const ROUNDS = [1, 3, 5, 7, 10, INFINITE_CYCLES];
const PLAYS_OF_ONE = [3, 5, 7, 10, 20, INFINITE_CYCLES];

/** The choices with the current one among them: the repeat sheet can set any number */
const withCurrent = (choices: number[], current: number) =>
    choices.includes(current) ? choices : [...choices, current].sort((a, b) => (a || Infinity) - (b || Infinity));

const samePlan = (a: RepeatPlan, b: RepeatPlan) =>
    a.start === b.start && a.end === b.end && a.perVerse === b.perVerse && a.rangeCycles === b.rangeCycles;

/** Which verses of a passage to repeat and how many times, and how far the recitation is. */
export const PassageRepeat: React.FC<{ range: VerseRange }> = ({ range }) => {
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { settings, updateSettings } = useSettings();
    const { audioState, repeatSession, startRepeat, changeRepeat, togglePlayPause, stop } = useGlobalAudio();
    const { surah, from, to } = range;
    const session = repeatSession?.surah === surah && repeatSession.plan.start >= from && repeatSession.plan.end <= to ? repeatSession : null;
    const [chosen, setChosen] = useState(() => (session ? { start: session.plan.start, end: session.plan.end } : { start: from, end: to }));
    const list = useRef<any>(null);

    const single = chosen.start === chosen.end;
    const endless = isInfiniteCycles(settings.repeatRangeCycles);
    const planOf = (verses: typeof chosen, perVerse: number, rangeCycles: number): RepeatPlan => ({
        ...verses,
        perVerse,
        // Rounds of a single verse would only multiply its own count
        rangeCycles: verses.start === verses.end && !isInfiniteCycles(rangeCycles) ? 1 : rangeCycles,
        gapMs: settings.repeatGapMs,
    });
    const plan = planOf(chosen, settings.repeatPerVerse, settings.repeatRangeCycles);
    const playing = !!session && (audioState.isPlaying || audioState.isLoading || session.waiting);
    const resumable = !!session && !playing && samePlan(session.plan, plan);
    const position = session && samePlan(session.plan, plan) ? session.position : null;

    const currentVerse = position?.verse;
    useEffect(() => {
        if (currentVerse) list.current?.scrollToIndex({ index: currentVerse - from, viewPosition: 0.5, animated: true });
    }, [currentVerse, from]);

    /** One verse first; a second touch takes the verses up to it, a third starts again */
    const chooseVerse = (verse: number) => {
        const next = single && verse !== chosen.start && !(from === to)
            ? { start: Math.min(chosen.start, verse), end: Math.max(chosen.start, verse) }
            : { start: verse, end: verse };
        setChosen(next);
        if (playing) changeRepeat(planOf(next, settings.repeatPerVerse, settings.repeatRangeCycles));
    };

    const chooseCounts = (perVerse: number, rangeCycles: number) => {
        updateSettings({ repeatPerVerse: perVerse, repeatRangeCycles: rangeCycles });
        if (playing) changeRepeat(planOf(chosen, perVerse, rangeCycles));
    };

    const press = () => {
        if (playing) void stop();
        else if (resumable) void togglePlayPause();
        else void startRepeat(surah, plan);
    };

    const doneOf = (verse: number) => {
        if (!position || verse > position.verse) return 0;
        return verse < position.verse ? plan.perVerse : position.repeat;
    };

    const renderCounts = (label: string, choices: number[], value: number, onChoose: (count: number) => void) => (
        <View style={styles.counts} accessibilityRole="radiogroup" accessibilityLabel={label}>
            <Text style={styles.label}>{label}</Text>
            {withCurrent(choices, value).map(count => (
                <TouchableOpacity
                    key={count}
                    style={styles.count}
                    onPress={() => onChoose(count)}
                    activeOpacity={0.6}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: count === value }}
                    accessibilityLabel={isInfiniteCycles(count) ? t('myVerses.repeat.endless') : String(count)}
                >
                    <Text style={[styles.countText, count === value && styles.countChosen]}>{isInfiniteCycles(count) ? '∞' : count}</Text>
                    {count === value && <View style={styles.countRule} />}
                </TouchableOpacity>
            ))}
        </View>
    );

    let buttonKey = 'start';
    if (resumable) buttonKey = 'resume';

    return (
        <View style={styles.panel}>
            <FlatList
                ref={list}
                horizontal
                data={Array.from({ length: to - from + 1 }, (_, i) => from + i)}
                keyExtractor={(verse: number) => String(verse)}
                getItemLayout={(_: unknown, index: number) => ({ length: RING_SIZE + SPACING.sm, offset: (RING_SIZE + SPACING.sm) * index, index })}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.verses}
                renderItem={({ item: verse }: { item: number }) => (
                    <View style={styles.verse}>
                        <VerseRepeatRing
                            number={verse}
                            chosen={verse >= chosen.start && verse <= chosen.end}
                            current={verse === currentVerse}
                            plays={plan.perVerse}
                            done={doneOf(verse)}
                            onPress={() => chooseVerse(verse)}
                        />
                    </View>
                )}
            />
            <View style={styles.form}>
                {single
                    ? renderCounts(t('myVerses.repeat.times'), PLAYS_OF_ONE, endless ? INFINITE_CYCLES : settings.repeatPerVerse, count =>
                        (isInfiniteCycles(count) ? chooseCounts(settings.repeatPerVerse, INFINITE_CYCLES) : chooseCounts(count, endless ? 1 : settings.repeatRangeCycles)))
                    : (
                        <>
                            {renderCounts(t('myVerses.repeat.perVerse'), PLAYS, settings.repeatPerVerse, count => chooseCounts(count, settings.repeatRangeCycles))}
                            {renderCounts(t('myVerses.repeat.rounds'), ROUNDS, settings.repeatRangeCycles, count => chooseCounts(settings.repeatPerVerse, count))}
                        </>
                    )}
                <AppButton title={playing ? t('myVerses.stop') : t(`myVerses.repeat.${buttonKey}`)} onPress={press} style={styles.button} />
            </View>
        </View>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    panel: {
        marginHorizontal: SPACING.md,
        marginBottom: SPACING.md,
        paddingVertical: SPACING.md,
        borderTopWidth: 1,
        borderBottomWidth: 1,
        borderColor: theme.accent + '55',
    },
    // Centered when they fit, scrolled when they don't
    verses: {
        flexGrow: 1,
        justifyContent: 'center',
        paddingBottom: SPACING.sm,
    },
    verse: {
        width: RING_SIZE + SPACING.sm,
        alignItems: 'center',
    },
    // Kept together in the middle of a wide window
    form: {
        width: '100%',
        maxWidth: 480,
        alignSelf: 'center',
    },
    counts: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    label: {
        width: 96,
        fontSize: FONT_SIZES.medium,
        color: theme.textSecondary,
    },
    count: {
        flex: 1,
        minHeight: 44,
        alignItems: 'center',
        justifyContent: 'center',
    },
    countText: {
        fontSize: FONT_SIZES.medium,
        color: theme.textSecondary,
    },
    countChosen: {
        fontWeight: '600',
        color: theme.text,
    },
    countRule: {
        position: 'absolute',
        bottom: 8,
        width: 18,
        height: 2,
        borderRadius: 1,
        backgroundColor: theme.accent,
    },
    button: {
        marginTop: SPACING.md,
    },
});
