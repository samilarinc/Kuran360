import React from 'react';
import { Text, TouchableOpacity, StyleSheet } from 'react-native';
import { type LucideIcon } from 'lucide-react-native';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { FONT_SIZES, SPACING, Theme } from '@/theme';

const HEIGHT = 36;

interface FilterChipProps {
    label: string;
    icon: LucideIcon;
    selected: boolean;
    onPress: () => void;
}

/** A filter that is on or off, in a row above a list: filled ink green with a gilded icon while on, like a chosen segment */
export const FilterChip: React.FC<FilterChipProps> = ({ label, icon: Icon, selected, onPress }) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    return (
        <TouchableOpacity
            style={[styles.chip, selected && styles.chipOn]}
            onPress={onPress}
            hitSlop={{ top: 4, bottom: 4 }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={label}
        >
            <Icon size={16} color={selected ? theme.featuredIcon : theme.iconPrimary} />
            <Text style={[styles.text, selected && styles.textOn]}>{label}</Text>
        </TouchableOpacity>
    );
};

const createStyles = (theme: Theme) =>
    StyleSheet.create({
        chip: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.xs + 2,
            height: HEIGHT,
            paddingHorizontal: SPACING.md,
            borderRadius: HEIGHT / 2,
            borderWidth: 1,
            borderColor: theme.border,
            backgroundColor: theme.cardBackground,
        },
        chipOn: {
            backgroundColor: theme.featured,
            borderColor: theme.featuredBorder,
        },
        text: {
            fontSize: FONT_SIZES.small,
            fontWeight: '600',
            color: theme.textSecondary,
        },
        textOn: {
            color: theme.featuredText,
        },
    });
