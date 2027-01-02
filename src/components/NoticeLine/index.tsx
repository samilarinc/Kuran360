import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { TriangleAlert } from 'lucide-react-native';
import { CommonStyles, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { LINE_HEIGHTS, SPACING, Theme } from '@/theme';

/** One sentence about a limit of what the screen shows, with nothing to press */
export const NoticeLine: React.FC<{ text: string }> = ({ text }) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    return (
        <View style={styles.row}>
            <TriangleAlert size={16} color={theme.warning} />
            <Text style={styles.text}>{text}</Text>
        </View>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    row: {
        ...common.rowGap,
        marginBottom: SPACING.md,
        marginHorizontal: SPACING.xs,
    },
    text: {
        ...common.smallText,
        flex: 1,
        fontSize: 14,
        lineHeight: LINE_HEIGHTS.small + 2,
        color: theme.text,
    },
});
