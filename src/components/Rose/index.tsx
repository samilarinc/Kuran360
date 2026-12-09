import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { SPACING } from '@/theme';
import { Rose } from './Rose';

export { Rose, RoseIcon } from './Rose';

const ORNAMENT = 64;

/** A gilded rose with a green stem between two hairlines, opening the Seerah like an illumination at the head of a page */
export const RoseOrnament: React.FC = () => {
    const { theme } = useTheme();
    const rule = [styles.rule, { backgroundColor: theme.accent + '66' }];
    return (
        <View style={styles.row} accessible={false}>
            <View style={rule} />
            <Rose size={ORNAMENT} color={theme.accent} leafColor={theme.iconPrimary} />
            <View style={rule} />
        </View>
    );
};

const styles = StyleSheet.create({
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.md,
        marginBottom: SPACING.md,
    },
    rule: {
        flex: 1,
        height: 1,
    },
});
