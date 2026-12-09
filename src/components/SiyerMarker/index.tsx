import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';

interface SiyerMarkerProps {
    size: number;
    filled?: boolean;
}

/** A gilded lozenge, the illumination ornament that marks an event on the Seerah timelines. */
export const SiyerMarker: React.FC<SiyerMarkerProps> = ({ size, filled }) => {
    const { theme } = useTheme();
    return (
        <View
            style={[
                styles.marker,
                {
                    width: size,
                    height: size,
                    borderColor: theme.accent,
                    backgroundColor: filled ? theme.accent : theme.background,
                },
            ]}
        />
    );
};

const styles = StyleSheet.create({
    marker: {
        borderWidth: 1.5,
        transform: [{ rotate: '45deg' }],
    },
});
