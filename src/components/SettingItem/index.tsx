import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ModernSwitch } from '../ModernSwitch';
import { Theme, SPACING, RADIUS } from '@/theme';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';

interface SettingItemProps {
    title: string;
    description?: string;
    /** Shown right after the description in the theme's warning color */
    warning?: string;
    /** 'error' paints the warning red (default: warning color) */
    warningTone?: 'warning' | 'error';
    value: boolean;
    onValueChange: (value: boolean) => void;
    icon?: React.ReactNode;
    iconColor?: string;
    theme: Theme;
    disabled?: boolean;
}

export const SettingItem: React.FC<SettingItemProps> = ({
    title,
    description,
    warning,
    warningTone = 'warning',
    value,
    onValueChange,
    icon,
    iconColor,
    theme,
    disabled = false
}) => {
    const { common } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <View style={styles.settingItem}>
            <View style={common.rowFill}>
                {icon && (
                    <View style={[styles.settingIconWrap, iconColor && { backgroundColor: iconColor + '1A' }, disabled && common.disabled]}>
                        {icon}
                    </View>
                )}
                <View style={styles.settingInfo}>
                    <Text style={[styles.settingLabel, disabled && styles.settingLabelDisabled]}>
                        {title}
                    </Text>
                    {(description || warning) && (
                        <Text style={[styles.settingDescription, disabled && styles.settingDescriptionDisabled]}>
                            {description}
                            {warning && <Text style={warningTone === 'error' ? styles.settingWarningError : styles.settingWarning}>{description ? ' ' : ''}{warning}</Text>}
                        </Text>
                    )}
                </View>
            </View>
            <ModernSwitch
                value={value}
                onValueChange={onValueChange}
                disabled={disabled}
                theme={theme}
                accessibilityLabel={title}
            />
        </View>
    );
};

export const createStyles = (theme: Theme, common: CommonStyles) => {

    return StyleSheet.create({
        settingItem: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: SPACING.md,
            paddingVertical: SPACING.sm,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: theme.border + '30',
        },
        settingIconWrap: {
            width: 30,
            height: 30,
            borderRadius: RADIUS.sm,
            justifyContent: 'center',
            alignItems: 'center',
            marginRight: SPACING.md,
        },
        settingInfo: {
            flex: 1,
            marginRight: SPACING.md,
        },
        settingLabel: {
            ...common.text,
            fontWeight: '500',
        },
        settingLabelDisabled: {
            color: theme.textSecondary,
        },
        settingDescription: {
            ...common.smallText,
            color: theme.secondary,
            lineHeight: 18,
            marginTop: 2,
        },
        settingWarning: {
            color: theme.warning,
            fontWeight: '600',
        },
        settingWarningError: {
            color: theme.error,
            fontWeight: '600',
        },
        settingDescriptionDisabled: {
            color: theme.border,
        },
    });
};
