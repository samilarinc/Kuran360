import React from 'react';
import { StyleSheet } from 'react-native';
import { SearchInput } from '@/components/SearchInput';
import { TRANSLATION_FONT_FAMILY } from '@/constants/fonts';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { Theme } from '@/theme';

interface WordSearchInputProps {
    value: string;
    onChangeText: (text: string) => void;
    placeholder: string;
    onSubmit?: () => void;
    loading?: boolean;
}

/** The search pages' field: the word is written on a gilded rule, like a concordance's headword */
export const WordSearchInput: React.FC<WordSearchInputProps> = ({ value, onChangeText, placeholder, onSubmit, loading }) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    return (
        <SearchInput
            icon
            iconColor={theme.accent}
            style={styles.container}
            inputStyle={styles.input}
            value={value}
            onChangeText={onChangeText}
            onClear={() => onChangeText('')}
            onSubmit={onSubmit}
            placeholder={placeholder}
            returnKeyType="search"
            autoFocus
            loading={loading}
        />
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    container: {
        backgroundColor: 'transparent',
        borderWidth: 0,
        borderBottomWidth: 2,
        borderColor: theme.accent,
        borderRadius: 0,
        paddingHorizontal: 0,
    },
    input: {
        height: 56,
        fontFamily: TRANSLATION_FONT_FAMILY,
        fontSize: 20,
    },
});
