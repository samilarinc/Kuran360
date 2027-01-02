import React from 'react';
import { ActivityIndicator, TouchableOpacity, Text, StyleProp, ViewStyle, TextStyle, StyleSheet } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { SPACING, FONT_SIZES, RADIUS } from '@/theme';

export type AppButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'translucent';
export type AppButtonSize = 'small' | 'medium' | 'large';
export type AppButtonShape = 'default' | 'circle';

interface AppButtonProps {
    title?: string;
    onPress: () => void;
    variant?: AppButtonVariant;
    size?: AppButtonSize;
    shape?: AppButtonShape;
    icon?: string | React.ReactNode;
    iconPosition?: 'left' | 'right';
    disabled?: boolean;
    loading?: boolean;
    style?: StyleProp<ViewStyle>;
    textStyle?: StyleProp<TextStyle>;
    /** Read by screen readers; needed for icon-only buttons */
    accessibilityLabel?: string;
    /** The web's right click menu: `screenLinkProps` or `externalLinkProps` (navigation/webLinks) */
    linkProps?: object;
}

export const AppButton: React.FC<AppButtonProps> = ({
    title,
    onPress,
    variant = 'primary',
    size = 'medium',
    shape = 'default',
    icon,
    accessibilityLabel,
    iconPosition = 'left',
    disabled = false,
    loading = false,
    style,
    textStyle,
    linkProps,
}) => {
    const { theme } = useTheme();
    const [background, foreground] = disabled
        ? [theme.border, theme.textSecondary]
        : ({
            primary: [theme.featured, theme.featuredText],
            secondary: [theme.secondary, theme.headerText],
            danger: [theme.error, theme.headerText],
            translucent: ['rgba(255, 255, 255, 0.2)', theme.headerText],
            outline: ['transparent', theme.primary],
            ghost: ['transparent', theme.primary],
        } as const)[variant];
    const sizing = SIZES[size];
    const textColor = { color: foreground };

    const buttonStyles = [
        styles.button,
        { backgroundColor: background },
        variant === 'primary' && !disabled && { borderWidth: 1, borderColor: theme.featuredBorder },
        variant === 'outline' && { borderWidth: 1, borderColor: disabled ? theme.border : theme.primary },
        shape === 'circle'
            ? { width: sizing.circle, height: sizing.circle, borderRadius: sizing.circle / 2 }
            : { paddingVertical: sizing.paddingVertical, paddingHorizontal: sizing.paddingHorizontal },
        style,
        disabled && styles.disabled,
    ];

    const renderIcon = () => {
        if (!icon) return null;
        if (typeof icon === 'string') {
            return <Text style={[styles.icon, textColor]}>{icon}</Text>;
        }
        // The gilded icon of the featured cards
        if (variant === 'primary' && !disabled && React.isValidElement<{ color?: string }>(icon)) {
            return React.cloneElement(icon, { color: theme.featuredIcon });
        }
        return icon;
    };

    return (
        <TouchableOpacity
            style={buttonStyles}
            onPress={onPress}
            disabled={disabled || loading}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel ?? title}
            {...linkProps}
        >
            {loading ? (
                <ActivityIndicator size="small" color={variant === 'outline' || variant === 'ghost' ? theme.primary : theme.headerText} />
            ) : (
                <>
                    {iconPosition === 'left' && renderIcon()}
                    {title && (
                        <Text style={[styles.text, textColor, { fontSize: sizing.fontSize }, textStyle]}>
                            {title}
                        </Text>
                    )}
                    {iconPosition === 'right' && renderIcon()}
                </>
            )}
        </TouchableOpacity>
    );
};

const SIZES = {
    small: { paddingVertical: SPACING.xs, paddingHorizontal: SPACING.sm, fontSize: FONT_SIZES.small, circle: 36 },
    medium: { paddingVertical: SPACING.sm, paddingHorizontal: SPACING.md, fontSize: FONT_SIZES.medium, circle: 48 },
    large: { paddingVertical: SPACING.sm + SPACING.xs, paddingHorizontal: SPACING.lg, fontSize: FONT_SIZES.medium, circle: 60 },
};

const styles = StyleSheet.create({
    button: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: SPACING.sm,
        borderRadius: RADIUS.md,
    },
    text: {
        fontWeight: '600',
    },
    icon: {
        fontSize: 18,
    },
    disabled: {
        opacity: 0.6,
    },
});
