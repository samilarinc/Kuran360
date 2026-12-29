import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { InfinityIcon } from 'lucide-react-native';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { getSurahsList } from '@/data/quranData';
import { getSurahNameByNumber } from '@/utils/surahName';
import {
    INFINITE_CYCLES, MAX_PER_VERSE, MAX_RANGE_CYCLES, REPEAT_GAP_OPTIONS_MS, RepeatPlan, isInfiniteCycles, normalizeRepeatPlan,
} from '@/utils/repeatSequence';
import { SPACING } from '@/theme';
import { AppButton } from '../AppButton';
import { Stepper } from './Stepper';
import { formatRepeatSummary } from './format';
import { createStyles } from './index.styles';
import { SlidingModal } from '@/components/SlidingModal';

// "+5 ayet" chip
const RANGE_STEP = 5;

export interface RepeatSheetTarget {
    /** Changes on every opening, so the form starts over */
    id: number;
    surah: number;
    verse: number;
    /** The surah's verse count, used when the surah list doesn't have it */
    verseCount?: number;
}

interface RepeatSheetProps {
    target: RepeatSheetTarget | null;
    onClose: () => void;
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

/** Bottom sheet that sets up and starts a verse repeat session. */
export const RepeatSheet: React.FC<RepeatSheetProps> = ({ target, onClose }) => {
    const { common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { t } = useTranslation();
    const insets = useSafeAreaInsets();
    // Kept while the sheet slides away, so its content doesn't vanish mid-animation
    const lastTarget = useRef(target);
    if (target) lastTarget.current = target;
    const shown = lastTarget.current;

    return (
        <SlidingModal visible={!!target} onRequestClose={onClose}>
            <View style={common.sheetOverlay}>
                <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('audioBar.close')} />
                <View style={[common.sheetContainer, { paddingBottom: SPACING.sm + insets.bottom }]}>
                    <View style={common.sheetHandle} />
                    <View style={[common.pickerHeader, styles.header]}>
                        <Text style={common.pickerHeaderTitle}>{t('repeat.title')}</Text>
                        <TouchableOpacity onPress={onClose} style={common.pickerCloseButton} accessibilityLabel={t('audioBar.close')}>
                            <Text style={common.pickerCloseButtonText}>✕</Text>
                        </TouchableOpacity>
                    </View>
                    {shown && <RepeatForm key={shown.id} target={shown} onDone={onClose} />}
                </View>
            </View>
        </SlidingModal>
    );
};

const RepeatForm: React.FC<{ target: RepeatSheetTarget; onDone: () => void }> = ({ target, onDone }) => {
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { t } = useTranslation();
    const { settings, updateSettings } = useSettings();
    const { startRepeat, cancelRepeat, repeatSession } = useGlobalAudio();

    const verseCount = getSurahsList().find(s => s.number === target.surah)?.verseCount
        || target.verseCount
        || target.verse;

    // Opened on a verse of the running session: start from its settings; otherwise from this verse and the last used counts
    const [initial] = useState<RepeatPlan>(() => {
        const session = repeatSession?.surah === target.surah
            && target.verse >= repeatSession.plan.start && target.verse <= repeatSession.plan.end
            ? repeatSession.plan
            : null;
        return normalizeRepeatPlan(session ?? {
            start: target.verse,
            end: target.verse,
            perVerse: settings.repeatPerVerse,
            rangeCycles: settings.repeatRangeCycles,
            gapMs: settings.repeatGapMs,
        }, verseCount);
    });
    const [range, setRange] = useState({ start: initial.start, end: initial.end });
    const [perVerse, setPerVerse] = useState(initial.perVerse);
    const [continuous, setContinuous] = useState(isInfiniteCycles(initial.rangeCycles));
    const [cycles, setCycles] = useState(isInfiniteCycles(initial.rangeCycles) ? 1 : initial.rangeCycles);
    const [gapMs, setGapMs] = useState<number>(
        (REPEAT_GAP_OPTIONS_MS as readonly number[]).includes(initial.gapMs) ? initial.gapMs : 0,
    );

    const plan: RepeatPlan = {
        start: range.start,
        end: range.end,
        perVerse,
        rangeCycles: continuous ? INFINITE_CYCLES : cycles,
        gapMs,
    };

    // A later start takes the end along, so start ≤ end always holds
    const stepStart = (delta: number) => setRange(r => {
        const start = clamp(r.start + delta, 1, verseCount);
        return { start, end: Math.max(start, r.end) };
    });
    const stepEnd = (delta: number) => setRange(r => ({ ...r, end: clamp(r.end + delta, r.start, verseCount) }));
    const stepCycles = (delta: number) => {
        // Stepping out of "continuous" picks up the count from before
        if (continuous) setContinuous(false);
        else setCycles(c => clamp(c + delta, 1, MAX_RANGE_CYCLES));
    };

    const handleStart = () => {
        updateSettings({ repeatPerVerse: plan.perVerse, repeatRangeCycles: plan.rangeCycles, repeatGapMs: plan.gapMs });
        onDone();
        void startRepeat(target.surah, plan);
    };
    const handleStop = () => {
        cancelRepeat();
        onDone();
    };

    const chips = [
        { key: 'thisVerse', label: t('repeat.thisVerse'), active: range.end === range.start, onPress: () => setRange(r => ({ ...r, end: r.start })) },
        { key: 'plusFive', label: t('repeat.plusVerses', { count: RANGE_STEP }), active: false, disabled: range.end >= verseCount, onPress: () => setRange(r => ({ ...r, end: Math.min(verseCount, r.end + RANGE_STEP) })) },
        { key: 'toSurahEnd', label: t('repeat.toSurahEnd'), active: range.end === verseCount && range.start !== verseCount, onPress: () => setRange(r => ({ ...r, end: verseCount })) },
    ];

    return (
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <View>
                <Text style={common.groupLabel}>{`${t('repeat.range')} · ${getSurahNameByNumber(t, target.surah)}`}</Text>
                <View style={common.groupCard}>
                    <View style={styles.row}>
                        <Text style={styles.rowLabel} numberOfLines={1}>{t('repeat.startVerse')}</Text>
                        <Stepper
                            value={String(range.start)}
                            label={t('repeat.startVerse')}
                            onStep={stepStart}
                            canDecrease={range.start > 1}
                            canIncrease={range.start < verseCount}
                        />
                    </View>
                    <View style={styles.rowDivider} />
                    <View style={styles.row}>
                        <Text style={styles.rowLabel} numberOfLines={1}>{t('repeat.endVerse')}</Text>
                        <Stepper
                            value={String(range.end)}
                            label={t('repeat.endVerse')}
                            onStep={stepEnd}
                            canDecrease={range.end > range.start}
                            canIncrease={range.end < verseCount}
                        />
                    </View>
                    <View style={styles.chips}>
                        {chips.map(chip => (
                            <TouchableOpacity
                                key={chip.key}
                                style={[styles.chip, chip.active && styles.chipActive, chip.disabled && common.disabled]}
                                onPress={chip.onPress}
                                disabled={chip.disabled}
                                accessibilityRole="button"
                                accessibilityState={{ selected: chip.active, disabled: chip.disabled }}
                            >
                                <Text style={[styles.chipText, chip.active && styles.chipTextActive]}>{chip.label}</Text>
                            </TouchableOpacity>
                        ))}
                    </View>
                </View>
            </View>

            <View>
                <Text style={common.groupLabel}>{t('repeat.counts')}</Text>
                <View style={common.groupCard}>
                    <View style={styles.row}>
                        <Text style={styles.rowLabel} numberOfLines={1}>{t('repeat.perVerse')}</Text>
                        <Stepper
                            value={String(perVerse)}
                            label={t('repeat.perVerse')}
                            onStep={delta => setPerVerse(v => clamp(v + delta, 1, MAX_PER_VERSE))}
                            canDecrease={perVerse > 1}
                            canIncrease={perVerse < MAX_PER_VERSE}
                        />
                    </View>
                    <View style={styles.rowDivider} />
                    <View style={styles.row}>
                        <Text style={styles.rowLabel} numberOfLines={1}>{t('repeat.wholeRange')}</Text>
                        <View style={styles.rowControls}>
                            <Stepper
                                value={continuous ? '∞' : String(cycles)}
                                label={t('repeat.wholeRange')}
                                onStep={stepCycles}
                                canDecrease={continuous || cycles > 1}
                                canIncrease={continuous || cycles < MAX_RANGE_CYCLES}
                            />
                            <Pressable
                                style={[styles.stepButton, continuous && styles.stepButtonActive]}
                                onPress={() => setContinuous(c => !c)}
                                hitSlop={4}
                                accessibilityRole="switch"
                                accessibilityState={{ checked: continuous }}
                                accessibilityLabel={t('repeat.continuous')}
                            >
                                <InfinityIcon size={20} color={continuous ? theme.featuredIcon : theme.iconPrimary} />
                            </Pressable>
                        </View>
                    </View>
                </View>
            </View>

            <View>
                <Text style={common.groupLabel}>{t('repeat.gap')}</Text>
                <View style={common.segmented} accessibilityRole="radiogroup">
                    {REPEAT_GAP_OPTIONS_MS.map(ms => {
                        const active = ms === gapMs;
                        return (
                            <TouchableOpacity
                                key={ms}
                                style={[common.segment, active && common.segmentActive]}
                                onPress={() => setGapMs(ms)}
                                accessibilityRole="radio"
                                accessibilityState={{ selected: active }}
                            >
                                <Text style={[common.segmentText, active && common.segmentTextActive]} numberOfLines={1}>
                                    {ms === 0 ? t('repeat.gapNone') : t('repeat.gapSeconds', { count: ms / 1000 })}
                                </Text>
                                {active && <View style={common.segmentGilding} />}
                            </TouchableOpacity>
                        );
                    })}
                </View>
            </View>

            <Text style={styles.summary}>{formatRepeatSummary(t, target.surah, plan)}</Text>

            <View style={styles.actions}>
                <AppButton title={t('repeat.startButton')} onPress={handleStart} size="large" />
                {repeatSession && <AppButton title={t('repeat.stopSession')} onPress={handleStop} variant="ghost" />}
            </View>
        </ScrollView>
    );
};
