import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { screenLinkProps } from '@/navigation/webLinks';
import { Theme, TOUCH } from '@/theme';

interface OtherSearchRowProps {
    title: string;
    onPress: () => void;
    /** It opens another page */
    link?: boolean;
}

/** Another way to search, offered where nothing was found */
export const OtherSearchRow: React.FC<OtherSearchRowProps> = ({ title, onPress, link }) => {
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    return (
        <TouchableOpacity
            style={styles.row}
            onPress={onPress}
            activeOpacity={0.6}
            accessibilityRole={link ? 'link' : 'button'}
            {...(link && screenLinkProps)}
        >
            <Text style={[common.text, common.flex1]}>{title}</Text>
            <ChevronRight size={16} color={theme.accent} />
        </TouchableOpacity>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: TOUCH.min,
        borderBottomWidth: 1,
        borderBottomColor: theme.border,
    },
});
