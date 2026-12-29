import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

const INTERVAL_MS = 80;
/** Readings kept: the newest is the middle bar, older ones move out to both sides */
const HISTORY = 14;
const BAR_WIDTH = 4;
const SILENCE = Array<number>(HISTORY).fill(0);
const SLOTS = Array.from({ length: HISTORY * 2 - 1 }, (_, i) => Math.abs(i - (HISTORY - 1)));

interface VoiceBarsProps {
    /** Loudness now, 0–1 */
    getLevel: () => number;
    height: number;
    color: string;
}

/** Bars that rise with the voice, spreading out from the middle */
export const VoiceBars: React.FC<VoiceBarsProps> = ({ getLevel, height, color }) => {
    const [levels, setLevels] = useState(SILENCE);

    useEffect(() => {
        const timer = setInterval(() => {
            const level = getLevel();
            setLevels(previous => [level, ...previous.slice(0, HISTORY - 1)]);
        }, INTERVAL_MS);
        return () => clearInterval(timer);
    }, [getLevel]);

    return (
        <View style={[styles.row, { height }]} accessible={false}>
            {SLOTS.map((age, slot) => (
                <View
                    key={slot}
                    style={[styles.bar, {
                        height: BAR_WIDTH + levels[age] * (height - BAR_WIDTH),
                        backgroundColor: color,
                        opacity: 1 - (age / HISTORY) * 0.7,
                    }]}
                />
            ))}
        </View>
    );
};

const styles = StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 4 },
    bar: { width: BAR_WIDTH, borderRadius: BAR_WIDTH / 2 },
});
