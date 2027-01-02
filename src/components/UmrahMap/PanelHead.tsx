import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { FONT_SIZES, LINE_HEIGHTS, SPACING, TOUCH } from '@/theme';

/** The name of what the panel is about, the lines under it and the button that closes the panel */
export const PanelHead: React.FC<{ title: string; lines?: string[]; onClose: () => void }> = ({ title, lines = [], onClose }) => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    return (
        <View style={styles.head}>
            <View style={common.flex1}>
                <Text style={[common.textStrong, styles.title]} accessibilityRole="header">{title}</Text>
                {lines.map(line => <Text key={line} style={common.smallText}>{line}</Text>)}
            </View>
            <TouchableOpacity style={styles.close} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common.close')}>
                <X size={20} color={theme.textSecondary} />
            </TouchableOpacity>
        </View>
    );
};

const styles = StyleSheet.create({
    head: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: SPACING.sm,
    },
    title: {
        fontSize: FONT_SIZES.large,
        lineHeight: LINE_HEIGHTS.large,
    },
    // Its corner lines up with the panel's padding
    close: {
        width: TOUCH.min,
        height: TOUCH.min,
        margin: -SPACING.sm,
        alignItems: 'center',
        justifyContent: 'center',
    },
});
