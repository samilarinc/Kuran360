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
    /** Width and height of each star's button; just around the star when not given */
    touchSize?: number;
    /** Filled and empty stars; gilding and the border color by default */
    color?: string;
    emptyColor?: string;
    accessibilityLabel?: string;
}

/** Five stars: a read-only score, or a 1–5 picker when onChange is given */
export const StarRating: React.FC<StarRatingProps> = ({ value, onChange, size = 16, touchSize, color, emptyColor, accessibilityLabel }) => {
    const { theme } = useTheme();
    const filled = Math.round(value);
    const on = color ?? theme.accent;

    return (
        <View
            style={[styles.row, !!touchSize && styles.joined]}
            accessibilityLabel={accessibilityLabel}
            accessibilityRole={onChange ? 'radiogroup' : 'text'}
        >
            {[1, 2, 3, 4, 5].map(i => {
                const icon = (
                    <Star
                        size={size}
                        color={i <= filled ? on : emptyColor ?? theme.border}
                        fill={i <= filled ? on : 'transparent'}
                    />
                );
                return onChange ? (
                    <TouchableOpacity
                        key={i}
                        onPress={() => onChange(i)}
                        style={[styles.button, !!touchSize && [styles.touch, { width: touchSize, height: touchSize }], { outlineColor: on }]}
                        accessibilityRole="radio"
                        aria-checked={i === filled}
                        accessibilityLabel={accessibilityLabel ? `${accessibilityLabel}, ${i}` : String(i)}
                    >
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
    joined: { gap: 0, flexShrink: 1 },
    // Narrower only where the screen has no room for all five
    touch: { flexShrink: 1, minWidth: 0, paddingHorizontal: 0 },
    button: { padding: 4, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
});
