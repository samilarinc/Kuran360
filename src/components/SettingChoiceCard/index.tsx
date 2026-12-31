import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { RadioListLabel } from '@/components/RadioListRow';
import { CommonStyles, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { SPACING, Theme } from '@/theme';

interface SettingChoiceCardProps<T extends string> {
    title: string;
    options: { value: T; label: string; Icon?: LucideIcon }[];
    value: T;
    onChange: (value: T) => void;
}

/** A choice at the top of Settings (theme, language): a card with the app's segmented control, icons over the names */
export const SettingChoiceCard = <T extends string>({ title, options, value, onChange }: SettingChoiceCardProps<T>) => {
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <View style={styles.card}>
            <RadioListLabel>{title}</RadioListLabel>
            <View style={[common.segmented, styles.segmented]} accessibilityRole="tablist">
                {options.map(({ value: option, label, Icon }) => {
                    const active = option === value;
                    return (
                        <TouchableOpacity
                            key={option}
                            style={[common.segment, !!Icon && styles.segmentWithIcon, active && common.segmentActive]}
                            onPress={() => onChange(option)}
                            activeOpacity={0.8}
                            accessibilityRole="tab"
                            accessibilityState={{ selected: active }}
                        >
                            {Icon && <Icon size={17} color={active ? theme.featuredIcon : theme.textSecondary} />}
                            <Text style={[common.segmentText, active && common.segmentTextActive]} numberOfLines={1}>{label}</Text>
                            {active && <View style={common.segmentGilding} />}
                        </TouchableOpacity>
                    );
                })}
            </View>
        </View>
    );
};

const createStyles = (_theme: Theme, common: CommonStyles) =>
    StyleSheet.create({
        card: {
            ...common.card,
            padding: 0,
            marginBottom: SPACING.sm + SPACING.xs,
            overflow: 'hidden',
        },
        segmented: {
            marginHorizontal: SPACING.md,
            marginTop: SPACING.xs,
            marginBottom: SPACING.md,
        },
        // Icon over the name, with room below for the gilded rule
        segmentWithIcon: {
            gap: 3,
            paddingTop: SPACING.sm,
            paddingBottom: SPACING.sm + SPACING.xs,
            paddingHorizontal: SPACING.xs,
        },
    });
