import React, { useRef } from 'react';
import { ActivityIndicator, Pressable, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Pause, Play } from 'lucide-react-native';
import { formatClock, RATES } from '@/components/DhikrAudioBar';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import type { DhikrAudioState } from '@/hooks/useDhikrAudio';
import { SPACING } from '@/theme';
import { createStyles } from './index.styles';

/** Play, pause or loading, in gilding on ink green */
export const PlayGlyph: React.FC<Pick<DhikrAudioState, 'isLoading' | 'isPlaying'>> = ({ isLoading, isPlaying }) => {
    const { theme } = useTheme();
    if (isLoading) return <ActivityIndicator size="small" color={theme.featuredIcon} />;
    const Icon = isPlaying ? Pause : Play;
    return <Icon size={20} color={theme.featuredIcon} fill={theme.featuredIcon} />;
};

interface DuaDockProps {
    /** The stretch of the recording each section takes */
    stretches: { from: number; to: number }[];
    /** The sections' names, in the same order */
    titles: string[];
    state: DhikrAudioState;
    rate: number;
    onToggle: () => void;
    onSeek: (seconds: number) => void;
    onRateChange: (rate: number) => void;
}

/** The player at the foot of a dua: its line is cut at the sections */
export const DuaDock: React.FC<DuaDockProps> = ({ stretches, titles, state, rate, onToggle, onSeek, onRateChange }) => {
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const insets = useSafeAreaInsets();
    const widths = useRef<number[]>([]);
    const { position, duration } = state;
    const current = stretches.reduce((at, { from }, index) => (from <= position ? index : at), 0);

    return (
        <View style={[styles.dock, { paddingBottom: SPACING.sm + insets.bottom }]}>
            <View style={styles.dockColumn}>
                <View style={styles.seekLine}>
                    {stretches.map(({ from, to }, index) => (
                        <Pressable
                            key={from}
                            style={[styles.stretch, { flex: Math.max(to - from, 1) }]}
                            onLayout={event => { widths.current[index] = event.nativeEvent.layout.width; }}
                            onPress={event => {
                                // Pressed from the keyboard there is no place along the line: the section's start
                                const share = event.nativeEvent.locationX / widths.current[index];
                                onSeek(from + (Number.isFinite(share) ? Math.min(1, Math.max(0, share)) : 0) * (to - from));
                            }}
                            accessibilityRole="button"
                            accessibilityLabel={titles[index]}
                        >
                            <View style={styles.stretchLine} pointerEvents="none">
                                <View style={[styles.stretchFilled, { width: `${Math.min(1, Math.max(0, (position - from) / Math.max(to - from, 1))) * 100}%` }]} />
                            </View>
                        </Pressable>
                    ))}
                </View>
                <View style={styles.dockRow}>
                    <TouchableOpacity
                        style={styles.dockButton}
                        onPress={onToggle}
                        disabled={state.isLoading}
                        accessibilityRole="button"
                        accessibilityLabel={state.isPlaying ? t('zikirmatik.audio.pause') : t('zikirmatik.audio.play')}
                    >
                        <PlayGlyph isLoading={state.isLoading} isPlaying={state.isPlaying} />
                    </TouchableOpacity>
                    <View style={styles.dockTexts}>
                        <Text style={styles.dockTitle} numberOfLines={1}>{titles[current]}</Text>
                        <Text style={styles.dockClock}>{formatClock(position)} / {formatClock(duration)}</Text>
                    </View>
                    <TouchableOpacity
                        style={styles.dockButton}
                        onPress={() => onRateChange(RATES[(RATES.indexOf(rate) + 1) % RATES.length])}
                        accessibilityRole="button"
                        accessibilityLabel={t('audioBar.speed', { rate })}
                    >
                        <Text style={styles.dockRate}>{rate}x</Text>
                    </TouchableOpacity>
                </View>
            </View>
        </View>
    );
};
