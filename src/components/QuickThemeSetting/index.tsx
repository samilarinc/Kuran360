import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme as useMsarincTheme } from '@msarinc/ui';
import type { ThemePreference } from '@msarinc/theme-core';
import { Sun, Moon, Zap, SunMoon, type LucideIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { RadioListLabel } from '@/components/RadioListRow';
import { SPACING, Theme } from '@/theme';

const OPTIONS: { name: ThemePreference; Icon: LucideIcon; labelKey: string }[] = [
    { name: 'system', Icon: SunMoon, labelKey: 'settingsScreen.theme.system' },
    { name: 'light', Icon: Sun, labelKey: 'settingsScreen.theme.light' },
    { name: 'dark', Icon: Moon, labelKey: 'settingsScreen.theme.dark' },
    { name: 'lights-out', Icon: Zap, labelKey: 'settingsScreen.theme.lightsOut' },
];

/** Theme choice at the top of Settings: the app's segmented control, each option with its icon over its name. */
export const QuickThemeSetting: React.FC = () => {
    const { theme, common } = useTheme();
    const { preference, setTheme } = useMsarincTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);

    return (
        <View style={styles.card}>
            <RadioListLabel>{t('settingsScreen.themeLabel')}</RadioListLabel>
            <View style={[common.segmented, styles.segmented]} accessibilityRole="tablist">
                {OPTIONS.map(({ name, Icon, labelKey }) => {
                    const active = preference === name;
                    return (
                        <TouchableOpacity
                            key={name}
                            style={[common.segment, styles.segment, active && common.segmentActive]}
                            onPress={() => setTheme(name)}
                            activeOpacity={0.8}
                            accessibilityRole="tab"
                            accessibilityState={{ selected: active }}
                        >
                            <Icon size={17} color={active ? theme.featuredIcon : theme.textSecondary} />
                            <Text style={[common.segmentText, active && common.segmentTextActive]} numberOfLines={1}>
                                {t(labelKey)}
                            </Text>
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
            marginTop: SPACING.md,
            marginBottom: SPACING.sm + SPACING.xs,
            overflow: 'hidden',
        },
        segmented: {
            marginHorizontal: SPACING.md,
            marginTop: SPACING.xs,
            marginBottom: SPACING.md,
        },
        // Icon over the name, with room below for the gilded rule
        segment: {
            gap: 3,
            paddingTop: SPACING.sm,
            paddingBottom: SPACING.sm + SPACING.xs,
            paddingHorizontal: SPACING.xs,
        },
    });
