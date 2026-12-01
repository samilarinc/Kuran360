import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { BookOpen, Image as ImageIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { SPACING, FONT_SIZES, Theme } from '@/theme';
import { ARABIC_FONT_OPTIONS, getArabicFontFamily } from '@/constants/fonts';

// Narrowest chip that still fits a font's Arabic name and its Latin label
const MIN_CHIP_WIDTH = 96;

interface ArabicFontPickerProps {
    settings: any;
    updateSettings: (partial: any) => void;
}

export const ArabicFontPicker: React.FC<ArabicFontPickerProps> = ({ settings, updateSettings }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    // Laid out from the picker's own width: guessing it from the screen width overflowed the right edge
    const [available, setAvailable] = useState(0);

    const gap = SPACING.sm;
    const perRow = Math.max(2, Math.floor((available + gap) / (MIN_CHIP_WIDTH + gap)));
    const total = ARABIC_FONT_OPTIONS.length;
    const evenPerRow = Math.ceil(total / Math.ceil(total / perRow));
    const rows: typeof ARABIC_FONT_OPTIONS[] = [];
    for (let i = 0; i < total; i += evenPerRow) {
        rows.push(ARABIC_FONT_OPTIONS.slice(i, i + evenPerRow));
    }

    const chipWidth = (available - (evenPerRow - 1) * gap) / evenPerRow;

    const groups: { key: 'arabicFont' | 'imageArabicFont'; Icon: typeof BookOpen; label: string }[] = [
        { key: 'arabicFont', Icon: BookOpen, label: t('settingsScreen.fonts.readingFont') },
        { key: 'imageArabicFont', Icon: ImageIcon, label: t('settingsScreen.fonts.imageFont') },
    ];

    return (
        <View onLayout={e => setAvailable(e.nativeEvent.layout.width)}>
            {available > 0 && groups.map(({ key, Icon, label }, groupIdx) => (
                <View key={key} style={groupIdx === 0 && common.mbLg}>
                    <View style={[common.row, common.gapXs, common.mbSm]}>
                        <Icon size={14} color={theme.textSecondary} />
                        <Text style={common.sectionLabel}>
                            {label}
                        </Text>
                    </View>
                    {rows.map((row, rowIdx) => (
                        <View key={rowIdx} style={[styles.row, rowIdx < rows.length - 1 && styles.rowSpaced]}>
                            {row.map(font => {
                                const isSelected = settings[key] === font.id;
                                return (
                                    <TouchableOpacity
                                        key={font.id}
                                        onPress={() => updateSettings({ [key]: font.id })}
                                        style={[
                                            styles.fontChip,
                                            { width: chipWidth },
                                            isSelected && { backgroundColor: theme.primary, borderColor: theme.primary },
                                        ]}
                                    >
                                        {/* One line, shrunk to fit: two-word names wrapped and their second line was cut off */}
                                        <Text
                                            numberOfLines={1}
                                            adjustsFontSizeToFit
                                            minimumFontScale={0.6}
                                            style={[styles.fontChipArabic, { fontFamily: getArabicFontFamily(font), color: isSelected ? '#fff' : theme.text }]}
                                        >
                                            {font.labelAr}
                                        </Text>
                                        <Text
                                            numberOfLines={1}
                                            adjustsFontSizeToFit
                                            minimumFontScale={0.8}
                                            style={[styles.fontChipLabel, { color: isSelected ? 'rgba(255,255,255,0.8)' : theme.textSecondary }]}
                                        >
                                            {font.label}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    ))}
                </View>
            ))}
        </View>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    row: {
        flexDirection: 'row',
        gap: SPACING.sm,
    },
    rowSpaced: {
        marginBottom: SPACING.sm,
    },
    fontChip: {
        borderWidth: 1,
        borderColor: theme.border,
        borderRadius: 10,
        paddingVertical: SPACING.sm,
        paddingHorizontal: SPACING.sm,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.surface,
        minHeight: 76,
    },
    fontChipLabel: {
        fontSize: 10,
        color: theme.textSecondary,
        fontWeight: '500',
        textAlign: 'center',
        marginTop: 2,
    },
    fontChipArabic: {
        fontSize: FONT_SIZES.large + 2,
        // Room for each font's tall letters and marks: some fonts' ascent alone is 1.3em
        lineHeight: (FONT_SIZES.large + 2) * 1.9,
        color: theme.text,
        textAlign: 'center',
        writingDirection: 'rtl',
        alignSelf: 'stretch',
    },
});
