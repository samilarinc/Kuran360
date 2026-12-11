import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { useThemedStyles } from '@/contexts/ThemeContext';
import { createStyles } from './index.styles';

interface PageProgressLineProps {
    /** The page's verse ids in reading order */
    verseIds: string[];
}

/**
 * The pager's top hairline turned into a thin gilded line that fills as the page is read: the verses done, plus the
 * part read of the current one. Its own component, so the player's position ticks re-render only the line.
 */
export const PageProgressLine: React.FC<PageProgressLineProps> = ({ verseIds }) => {
    const { audioState, subscribeToPosition } = useGlobalAudio();
    const styles = useThemedStyles(createStyles);
    const verse = audioState.currentVerse;
    const index = verse ? verseIds.indexOf(verse.id) : -1;
    const duration = audioState.duration;
    const [fraction, setFraction] = useState(0);

    // A new verse starts from its beginning
    useEffect(() => { setFraction(0); }, [index]);
    useEffect(() => {
        if (index < 0 || !duration) return;
        const id = verseIds[index];
        return subscribeToPosition((verseId, positionMillis) => {
            if (verseId === id) setFraction(Math.min(Math.max(positionMillis / duration, 0), 1));
        });
    }, [index, duration, verseIds, subscribeToPosition]);

    const progress = verseIds.length && index >= 0 ? (index + fraction) / verseIds.length : 0;
    return (
        <View style={styles.progressTrack} pointerEvents="none">
            <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
        </View>
    );
};
