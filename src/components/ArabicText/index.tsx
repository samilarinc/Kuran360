import React from 'react';
import { GestureResponderEvent, StyleSheet, Text, StyleProp, TextStyle } from 'react-native';
import { useSettings } from '@/contexts/SettingsContext';
import { getFontOption, getArabicFontFamily, withArabicMarkRoom } from '@/constants/fonts';
import { WORD_END, wordEndStyle } from '@/utils/wordEndRoom';

interface ArabicTextProps {
    children: React.ReactNode;
    style?: StyleProp<TextStyle>;
    numberOfLines?: number;
    onPress?: (event: GestureResponderEvent) => void;
    selectable?: boolean;
    /** A word or name in a box as wide as itself: keeps its last letter from wrapping out of sight on Android. */
    singleWord?: boolean;
}

/** Renders Arabic text using the user's selected, bundled Arabic font (settings.arabicFont). */
export const ArabicText: React.FC<ArabicTextProps> = ({ children, style, numberOfLines, onPress, selectable, singleWord }) => {
    const { settings } = useSettings();
    const fontOption = getFontOption(settings.arabicFont);
    const flatStyle = StyleSheet.flatten(style) ?? {};
    const isBold = flatStyle.fontWeight === 'bold' || Number(flatStyle.fontWeight) >= 600;
    const fontFamily = getArabicFontFamily(fontOption, isBold);

    return (
        <Text style={withArabicMarkRoom([style, { fontFamily }, singleWord && wordEndStyle(flatStyle.fontSize ?? 14)], fontOption)} numberOfLines={numberOfLines} onPress={onPress} selectable={selectable}>
            {children}
            {singleWord && WORD_END}
        </Text>
    );
};
