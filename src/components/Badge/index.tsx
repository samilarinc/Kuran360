import React from 'react';
import { View, Text, StyleProp, ViewStyle, TextStyle, StyleSheet } from 'react-native';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { RADIUS, SPACING, Theme, FONT_SIZES } from '@/theme';

/** plain: colored words without a box */
export type BadgeVariant = 'solid' | 'plain';
export type BadgeSize = 'small' | 'medium';

interface BadgeProps {
    label: string;
    icon?: React.ReactNode;
    variant?: BadgeVariant;
    color?: string;
    size?: BadgeSize;
    style?: StyleProp<ViewStyle>;
    textStyle?: StyleProp<TextStyle>;
}

export const Badge: React.FC<BadgeProps> = ({
    label,
    icon,
    variant = 'solid',
    color,
    size = 'medium',
    style,
    textStyle,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const baseColor = color ?? theme.primary;

    return (
        <View
            style={[
                styles.badge,
                variant === 'solid' && [size === 'small' ? styles.sizeSmall : styles.sizeMedium, { backgroundColor: baseColor }],
                !!icon && styles.withIcon,
                style,
            ]}
        >
            {icon}
            <Text
                style={[
                    styles.text,
                    size === 'small' ? styles.textSmall : styles.textMedium,
                    { color: variant === 'solid' ? theme.headerText : baseColor },
                    textStyle,
                ]}
            >
                {label}
            </Text>
        </View>
    );
};

const createStyles = (_theme: Theme) => StyleSheet.create({
    badge: {
        alignSelf: 'flex-start',
    },
    withIcon: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    sizeSmall: {
        paddingHorizontal: SPACING.sm,
        paddingVertical: 2,
        borderRadius: RADIUS.sm,
    },
    sizeMedium: {
        paddingHorizontal: SPACING.sm,
        paddingVertical: 4,
        borderRadius: RADIUS.sm,
    },
    text: {
        fontWeight: '600',
    },
    textSmall: {
        fontSize: FONT_SIZES.small,
    },
    textMedium: {
        fontSize: FONT_SIZES.small,
    },
});
