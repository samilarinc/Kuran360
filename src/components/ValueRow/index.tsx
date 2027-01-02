import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ChevronRight, LucideIcon } from 'lucide-react-native';
import { CommonStyles, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { RADIUS, SPACING, Theme } from '@/theme';

interface ValueRowProps {
    icon: LucideIcon;
    title: string;
    onPress: () => void;
    /** The choice, on the right; for short ones */
    value?: string;
    /** The choice in small type under the title; for names that need the room */
    note?: string;
    /** The web's right click menu, `screenLinkProps` when the row leads to a screen */
    linkProps?: object;
}

/** A settings row whose value is chosen elsewhere, in a list or on a screen of its own: lined up with the switch rows */
export const ValueRow: React.FC<ValueRowProps> = ({ icon: Icon, title, onPress, value, note, linkProps }) => {
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    return (
        <TouchableOpacity style={styles.row} onPress={onPress} activeOpacity={0.7} accessibilityRole="button" {...linkProps}>
            <View style={styles.icon}>
                <Icon size={16} color={theme.iconPrimary} />
            </View>
            <View style={common.flex1}>
                <Text style={common.text}>{title}</Text>
                {!!note && <Text style={styles.note}>{note}</Text>}
            </View>
            {!!value && <Text style={styles.value} numberOfLines={1}>{value}</Text>}
            <ChevronRight size={16} color={theme.secondary} />
        </TouchableOpacity>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: SPACING.md,
        paddingVertical: SPACING.sm + SPACING.xs,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: theme.border + '30',
    },
    icon: {
        width: 30,
        height: 30,
        borderRadius: RADIUS.sm,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: SPACING.md,
        backgroundColor: theme.iconPrimary + '1A',
    },
    note: {
        ...common.smallText,
        color: theme.secondary,
        marginTop: 2,
    },
    value: {
        ...common.text,
        color: theme.secondary,
        marginRight: SPACING.xs,
        flexShrink: 1,
    },
});
