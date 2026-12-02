import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { SPACING, Theme } from '@/theme';

interface RadioListRowProps {
    title: string;
    selected: boolean;
    onPress: () => void;
    /** A short line under the title, only where something needs saying */
    note?: string;
    /** Shown at the right inside the choosing area, e.g. a font sample */
    accessory?: React.ReactNode;
    /** A separate control after the row, e.g. a play button; tapping it doesn't choose the row */
    action?: React.ReactNode;
}

/**
 * One choice in a settings list: lined up with the switch rows (same padding and hairline separator), the shared
 * picker radio on the left and a tinted background when chosen.
 */
export const RadioListRow: React.FC<RadioListRowProps> = ({ title, selected, onPress, note, accessory, action }) => {
    const { common } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <View style={[styles.row, selected && styles.rowSelected]}>
            <TouchableOpacity
                style={styles.choose}
                onPress={onPress}
                activeOpacity={0.7}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
            >
                <View style={[common.pickerRadio, selected && common.pickerRadioSelected]}>
                    {selected && <View style={common.pickerRadioDot} />}
                </View>
                <View style={common.flex1}>
                    <Text style={[styles.title, selected && styles.titleSelected]} numberOfLines={1}>
                        {title}
                    </Text>
                    {note && <Text style={styles.note}>{note}</Text>}
                </View>
                {accessory}
            </TouchableOpacity>
            {action}
        </View>
    );
};

/** The quiet label above a group of settings rows */
export const RadioListLabel: React.FC<{ children: string }> = ({ children }) => {
    const styles = useThemedStyles(createStyles);
    return <Text style={styles.label}>{children}</Text>;
};

const createStyles = (theme: Theme, common: CommonStyles) =>
    StyleSheet.create({
        row: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: SPACING.md,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: theme.border + '30',
        },
        rowSelected: {
            backgroundColor: theme.primary + '10',
        },
        choose: {
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.sm + SPACING.xs,
            paddingVertical: SPACING.sm + SPACING.xs,
        },
        title: {
            ...common.text,
        },
        titleSelected: {
            fontWeight: '600',
            color: theme.primary,
        },
        note: {
            ...common.smallText,
            color: theme.secondary,
            marginTop: 2,
        },
        label: {
            ...common.sectionLabel,
            paddingHorizontal: SPACING.md,
            paddingTop: SPACING.sm + SPACING.xs,
            paddingBottom: SPACING.xs,
        },
    });
