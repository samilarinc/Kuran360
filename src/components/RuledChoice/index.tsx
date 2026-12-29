import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useThemedStyles } from '@/contexts/ThemeContext';
import { SPACING, Theme, TOUCH } from '@/theme';

const HEIGHT = 44;
const SLOP_Y = (TOUCH.min - HEIGHT) / 2;

interface RuledChoiceProps {
    label: string;
    selected: boolean;
    onPress: () => void;
}

/** One of a few choices as a plain word; the gilded rule under it marks the chosen one */
export const RuledChoice: React.FC<RuledChoiceProps> = ({ label, selected, onPress }) => {
    const styles = useThemedStyles(createStyles);
    return (
        <TouchableOpacity
            style={styles.choice}
            onPress={onPress}
            activeOpacity={0.6}
            hitSlop={{ left: SPACING.sm, right: SPACING.sm, top: SLOP_Y, bottom: SLOP_Y }}
            accessibilityRole="button"
            accessibilityState={{ selected }}
        >
            <Text style={[styles.label, selected && styles.labelSelected]}>{label}</Text>
            {selected && <View style={styles.rule} />}
        </TouchableOpacity>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    choice: {
        minHeight: HEIGHT,
        minWidth: 24,
        alignItems: 'center',
        justifyContent: 'center',
    },
    label: {
        fontSize: 14,
        color: theme.textSecondary,
    },
    labelSelected: {
        fontWeight: '600',
        color: theme.text,
    },
    rule: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 8,
        height: 2,
        borderRadius: 1,
        backgroundColor: theme.accent,
    },
});
