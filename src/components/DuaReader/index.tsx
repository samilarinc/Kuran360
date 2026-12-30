import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { FontSizeToggle } from '@msarinc/ui';
import { AppHeader } from '@/components/AppHeader';
import { ScrollView } from '@/components/Scrollable';
import { getArabicFontFamily, getFontOption, SURAH_FONT_SIZE, withArabicMarkRoom } from '@/constants/fonts';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { Dua, duaStretches, partAtTime } from '@/data/duas';
import type { ActiveWord } from '@/hooks/useActiveWordIndex';
import { useDhikrAudio } from '@/hooks/useDhikrAudio';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { extrapolatePosition, followAlignment, steadyPosition } from '@/utils/playbackFollow';
import { guideTarget } from '@/services/guide';
import { DuaDock, PlayGlyph } from './DuaDock';
import { DuaPartRow, DuaSectionHeading } from './DuaPartRow';
import { createStyles } from './index.styles';

// Wide enough for the Arabic and the meaning side by side
const WIDE_FROM = 900;
// A word held long (crying, a pause) still sweeps in this time, then stays lit
const MAX_WORD_MS = 3000;
// Between the player's position reports the position is extrapolated from the clock, as for the verses
const EXTRAPOLATE_INTERVAL_MS = 40;
// Further back than this is a seek; less is the reports' jitter against the clock
const BACKWARD_TOLERANCE_MS = 800;

/** The word being recited at `seconds`: its part and index, or null between parts / before the first word. */
const wordAtTime = (dua: Dua, seconds: number, duration: number) => {
    const part = partAtTime(dua, seconds);
    const starts = dua.parts[part]?.words;
    if (!starts) return null;
    let index = -1;
    for (let i = 0; i < starts.length && starts[i] <= seconds; i++) index = i;
    if (index < 0) return null;
    // The recording may be cut right after the last word
    const end = starts[index + 1] ?? dua.parts[part + 1]?.start ?? Math.min(starts[index] + MAX_WORD_MS / 1000, duration);
    return {
        part,
        index,
        elapsedMs: (seconds - starts[index]) * 1000,
        durationMs: Math.min(Math.max((end - starts[index]) * 1000, 1), MAX_WORD_MS),
    };
};

/** A ready-made dua strung on a gilded thread, which fills as the recording is recited */
export const DuaReader: React.FC<{ dua: Dua; onBack: () => void; onHome: () => void }> = ({ dua, onBack, onHome }) => {
    const { common } = useTheme();
    const { t } = useTranslation();
    const { settings, updateSettings } = useSettings();
    const styles = useThemedStyles(createStyles);
    const verseAudio = useGlobalAudio();
    const [rate, setRate] = useState(1);
    const scrollRef = useRef<ScrollView>(null);
    const partLayouts = useRef<{ y: number; height: number }[]>([]);
    // What the scroll view shows, to leave a part that is already in view where it is
    const viewport = useRef({ y: 0, height: 0 });
    const reduceMotion = useReduceMotion();
    const wide = useWindowDimensions().width >= WIDE_FROM;
    const shownSeconds = useRef(0);

    const meanings = t(`duas.items.${dua.id}.parts`, { returnObjects: true }) as string[];
    const fontSize = settings.surahFontSize;
    const arabicFont = getFontOption(settings.arabicFont);
    const arabicStyle = useMemo(() => withArabicMarkRoom([
        common.arabicText,
        { fontFamily: getArabicFontFamily(arabicFont, true), fontSize, lineHeight: fontSize * 1.8 },
    ], arabicFont), [common, arabicFont, fontSize]);

    // Back to the start once it ends, which also clears the highlights
    const player = useDhikrAudio(dua.audio?.url ?? null, rate, () => { }, () => {
        // Android would play on after seeking back from the end
        void player.pause();
        void player.seek(0);
    }, {
        title: t(`duas.items.${dua.id}.title`),
        artist: dua.audio?.reciter,
    });
    const activePart = player.state.duration > 0 ? partAtTime(dua, player.state.position) : -1;

    // Word-by-word highlighting, like the verses of reciters with word timings
    const tracking = settings.wordTrackingEnabled && dua.parts.some(part => part.words);
    const [activeWord, setActiveWord] = useState<(Omit<ActiveWord, 'isPlaying'> & { part: number }) | null>(null);
    const { position, isPlaying, duration } = player.state;
    useEffect(() => {
        if (!tracking || duration === 0) {
            shownSeconds.current = 0;
            setActiveWord(null);
            return;
        }
        // Only re-renders when the word changes, not on every tick
        const moveTo = (reported: number) => {
            const seconds = steadyPosition(shownSeconds.current * 1000, reported * 1000, BACKWARD_TOLERANCE_MS) / 1000;
            shownSeconds.current = seconds;
            const next = wordAtTime(dua, seconds, duration);
            setActiveWord(prev => (prev?.part === next?.part && prev?.index === next?.index ? prev : next));
        };
        moveTo(position);
        const at = Date.now();
        const timer = isPlaying
            ? setInterval(() => moveTo(extrapolatePosition(position * 1000, Date.now() - at, rate) / 1000), EXTRAPOLATE_INTERVAL_MS)
            : null;
        return () => {
            if (timer) clearInterval(timer);
        };
    }, [tracking, dua, position, isPlaying, duration, rate]);

    // Keep the part being recited in view
    useEffect(() => {
        if (!player.state.isPlaying || activePart < 0) return;
        const layout = partLayouts.current[activePart];
        if (!layout || !followAlignment(layout.y - viewport.current.y, layout.height, viewport.current.height)) return;
        scrollRef.current?.scrollTo({ y: Math.max(0, layout.y - 8), animated: !reduceMotion });
    }, [activePart, player.state.isPlaying, reduceMotion]);

    const toggleAudio = () => {
        if (player.state.isPlaying) {
            void player.pause();
            return;
        }
        if (verseAudio.audioState.isPlaying) void verseAudio.pause();
        void player.play();
    };

    const playPart = useRef((_index: number) => { });
    playPart.current = index => {
        if (verseAudio.audioState.isPlaying) void verseAudio.pause();
        void player.play(dua.parts[index].start);
    };
    // Steady, so the rows that don't change aren't drawn again with every position report
    const handlePlayPart = useCallback((index: number) => playPart.current(index), []);
    const handlePartLayout = useCallback((index: number, layout: { y: number; height: number }) => {
        partLayouts.current[index] = layout;
    }, []);

    const title = t(`duas.items.${dua.id}.title`);
    const sections = (dua.sections ?? []).map(section => ({ ...section, title: t(`duas.items.${dua.id}.sections.${section.id}`) }));
    const started = duration > 0 && (isPlaying || position > 0);

    const filledOf = (index: number) => {
        if (!started || index > activePart) return 0;
        if (index < activePart) return 1;
        const start = dua.parts[index].start ?? 0;
        const end = dua.parts[index + 1]?.start ?? duration;
        return end > start ? Math.min(1, Math.max(0, (position - start) / (end - start))) : 1;
    };

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={title}
                showBackButton
                onBackPress={onBack}
                showHomeButton
                onHomePress={onHome}
                fontSizeToggle={
                    <FontSizeToggle
                        onDecrease={() => updateSettings({ surahFontSize: Math.max(SURAH_FONT_SIZE.min, fontSize - SURAH_FONT_SIZE.step) })}
                        onIncrease={() => updateSettings({ surahFontSize: Math.min(SURAH_FONT_SIZE.max, fontSize + SURAH_FONT_SIZE.step) })}
                        disabledDecrease={fontSize <= SURAH_FONT_SIZE.min}
                        disabledIncrease={fontSize >= SURAH_FONT_SIZE.max}
                        labels={{
                            decrease: t('surahDetailScreen.decreaseFontSize'),
                            increase: t('surahDetailScreen.increaseFontSize'),
                        }}
                    />
                }
            />
            <ScrollView
                ref={scrollRef}
                contentContainerStyle={styles.content}
                onLayout={event => { viewport.current.height = event.nativeEvent.layout.height; }}
                onScroll={event => { viewport.current.y = event.nativeEvent.contentOffset.y; }}
                scrollEventThrottle={100}
            >
                <View style={[styles.intro, wide && styles.introWide]}>
                    {dua.audio && (
                        <TouchableOpacity
                            ref={guideTarget('duas-play')}
                            style={styles.play}
                            onPress={toggleAudio}
                            disabled={player.state.isLoading}
                            accessibilityRole="button"
                            accessibilityLabel={isPlaying ? t('zikirmatik.audio.pause') : t('zikirmatik.audio.play')}
                        >
                            <View style={styles.playRing}>
                                <PlayGlyph isLoading={player.state.isLoading} isPlaying={isPlaying} />
                            </View>
                        </TouchableOpacity>
                    )}
                    <View style={!wide && common.flex1}>
                        {dua.audio?.reciter && <Text style={styles.reciter}>{dua.audio.reciter}</Text>}
                        <Text style={common.smallText}>{t(`duas.items.${dua.id}.description`)}</Text>
                        {player.state.failed && <Text style={styles.failed}>{t('zikirmatik.audio.loadError')}</Text>}
                    </View>
                </View>
                {dua.parts.map((part, index) => {
                    const section = sections.find(({ from }) => from === index);
                    const reached = started && index <= activePart;
                    return (
                        <React.Fragment key={index}>
                            {section && <DuaSectionHeading title={section.title} wide={wide} reached={reached} />}
                            <DuaPartRow
                                part={part}
                                index={index}
                                meaning={meanings[index]}
                                wide={wide}
                                arabicStyle={arabicStyle}
                                showTransliteration={settings.showTransliteration}
                                tracking={tracking}
                                activeWord={activeWord?.part === index ? activeWord : null}
                                isPlaying={isPlaying}
                                rate={rate}
                                filled={filledOf(index)}
                                reached={reached}
                                dimmed={isPlaying && activePart >= 0 && index !== activePart}
                                onPlay={dua.audio && part.start !== undefined ? handlePlayPart : undefined}
                                onLayout={handlePartLayout}
                            />
                        </React.Fragment>
                    );
                })}
            </ScrollView>
            {started && (
                <DuaDock
                    stretches={duaStretches(dua, duration)}
                    titles={sections.length > 0 ? sections.map(section => section.title) : [title]}
                    state={player.state}
                    rate={rate}
                    onToggle={toggleAudio}
                    onSeek={player.seek}
                    onRateChange={setRate}
                />
            )}
        </SafeAreaView>
    );
};
