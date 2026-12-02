import React from 'react';
import { TouchableOpacity, StyleSheet } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { SPACING, RADIUS } from '@/theme';

interface RowIconButtonProps {
    icon: LucideIcon;
    onPress: () => void;
    accessibilityLabel: string;
    /** Icon and tint color; the app's ink green by default */
    color?: string;
    /** Fills the icon, e.g. a play triangle */
    filled?: boolean;
    disabled?: boolean;
}

/** A small tinted icon button at the end of a settings or list row, the size of the switch rows' icon box. */
export const RowIconButton: React.FC<RowIconButtonProps> = ({ icon: Icon, onPress, accessibilityLabel, color, filled, disabled }) => {
    const { theme, common } = useTheme();
    const tint = color ?? theme.iconPrimary;
    return (
        <TouchableOpacity
            style={[styles.button, { backgroundColor: tint + '1A' }, disabled && common.disabled]}
            onPress={onPress}
            disabled={disabled}
            activeOpacity={0.6}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            hitSlop={8}
        >
            <Icon size={15} color={tint} fill={filled ? tint : 'none'} />
        </TouchableOpacity>
    );
};

const styles = StyleSheet.create({
    button: {
        width: 30,
        height: 30,
        borderRadius: RADIUS.sm,
        alignItems: 'center',
        justifyContent: 'center',
        marginLeft: SPACING.sm,
    },
});
