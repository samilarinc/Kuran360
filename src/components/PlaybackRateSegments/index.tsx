import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { PLAYBACK_RATES } from '@/contexts/AudioControlsContext';

interface PlaybackRateSegmentsProps {
    rate: number;
    onSelect: (rate: number) => void;
}

/** The playback rates in one segmented row, as the audio bar's speed sheet and the page audio sheet show them */
export const PlaybackRateSegments: React.FC<PlaybackRateSegmentsProps> = ({ rate: selectedRate, onSelect }) => {
    const { common } = useTheme();
    return (
        <View style={common.segmented} accessibilityRole="radiogroup">
            {PLAYBACK_RATES.map(rate => {
                const active = rate === selectedRate;
                return (
                    <TouchableOpacity
                        key={rate}
                        style={[common.segment, styles.segment, active && common.segmentActive]}
                        onPress={() => onSelect(rate)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: active }}
                    >
                        <Text style={[common.segmentText, active && common.segmentTextActive]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{rate}x</Text>
                        {active && <View style={common.segmentGilding} />}
                    </TouchableOpacity>
                );
            })}
        </View>
    );
};

const styles = StyleSheet.create({
    // Seven rates share the row: narrow side padding so 0.75x and 1.25x fit on a phone
    segment: {
        paddingHorizontal: 2,
    },
});
