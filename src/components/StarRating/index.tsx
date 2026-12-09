import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { Star } from 'lucide-react-native';
import { useTheme } from '@/contexts/ThemeContext';

interface StarRatingProps {
    /** 0–5; shown rounded to whole stars */
    value: number;
    /** Given: the stars are buttons that set 1–5 */
    onChange?: (value: number) => void;
    size?: number;
    accessibilityLabel?: string;
}

/** Five stars: a read-only score, or a 1–5 picker when onChange is given */
export const StarRating: React.FC<StarRatingProps> = ({ value, onChange, size = 16, accessibilityLabel }) => {
    const { theme } = useTheme();
    const filled = Math.round(value);

    return (
        <View style={styles.row} accessibilityLabel={accessibilityLabel} accessibilityRole={onChange ? 'adjustable' : 'text'}>
            {[1, 2, 3, 4, 5].map(i => {
                const icon = (
                    <Star
                        size={size}
                        color={i <= filled ? theme.accent : theme.border}
                        fill={i <= filled ? theme.accent : 'transparent'}
                    />
                );
                return onChange ? (
                    <TouchableOpacity key={i} onPress={() => onChange(i)} style={styles.button} accessibilityRole="button" accessibilityLabel={String(i)}>
                        {icon}
                    </TouchableOpacity>
                ) : (
                    <View key={i}>{icon}</View>
                );
            })}
        </View>
    );
};

const styles = StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 2 },
    button: { padding: 4 },
});
