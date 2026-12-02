import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { RadioListRow } from '@/components/RadioListRow';
import { SPACING, Theme } from '@/theme';
import { ARABIC_FONT_OPTIONS, getArabicFontFamily } from '@/constants/fonts';

type FontKey = 'arabicFont' | 'imageArabicFont';

const TARGETS: FontKey[] = ['arabicFont', 'imageArabicFont'];
const SAMPLE = 'بِسْمِ ٱللَّهِ';
const SAMPLE_SIZE = 18;

interface ArabicFontPickerProps {
    settings: any;
    updateSettings: (partial: any) => void;
}

/** The Arabic font for reading and the one for share images: pick the target above, then a font with its sample. */
export const ArabicFontPicker: React.FC<ArabicFontPickerProps> = ({ settings, updateSettings }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const [target, setTarget] = useState<FontKey>('arabicFont');

    return (
        <View>
            <View style={styles.targets}>
                <View style={common.segmented} accessibilityRole="tablist">
                    {TARGETS.map(key => {
                        const active = target === key;
                        return (
                            <TouchableOpacity
                                key={key}
                                style={[common.segment, styles.segment, active && common.segmentActive]}
                                onPress={() => setTarget(key)}
                                activeOpacity={0.8}
                                accessibilityRole="tab"
                                accessibilityState={{ selected: active }}
                            >
                                <Text style={[common.segmentText, active && common.segmentTextActive]} numberOfLines={1}>
                                    {t(key === 'arabicFont' ? 'settingsScreen.fonts.readingFont' : 'settingsScreen.fonts.imageFont')}
                                </Text>
                                {active && <View style={common.segmentGilding} />}
                            </TouchableOpacity>
                        );
                    })}
                </View>
            </View>
            {ARABIC_FONT_OPTIONS.map(font => {
                const selected = settings[target] === font.id;
                return (
                    <RadioListRow
                        key={font.id}
                        title={font.label}
                        selected={selected}
                        onPress={() => updateSettings({ [target]: font.id })}
                        accessory={
                            <Text
                                style={[styles.sample, { fontFamily: getArabicFontFamily(font), color: selected ? theme.primary : theme.text }]}
                                numberOfLines={1}
                            >
                                {SAMPLE}
                            </Text>
                        }
                    />
                );
            })}
        </View>
    );
};

const createStyles = (_theme: Theme) =>
    StyleSheet.create({
        targets: {
            paddingHorizontal: SPACING.md,
            paddingVertical: SPACING.sm + SPACING.xs,
        },
        segment: {
            minHeight: 36,
        },
        sample: {
            fontSize: SAMPLE_SIZE,
            // Room for each font's tall letters and marks: some fonts' ascent alone is 1.3em
            lineHeight: SAMPLE_SIZE * 1.8,
            marginVertical: -SPACING.xs,
            writingDirection: 'rtl',
        },
    });
