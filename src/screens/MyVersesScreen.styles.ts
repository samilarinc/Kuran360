import { StyleSheet } from 'react-native';
import { FONT_SIZES, SPACING, Theme } from '@/theme';
import type { CommonStyles } from '@/contexts/ThemeContext';

export const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    // Vertical only: the verse cards bring their own side margin, like in the reader
    list: {
        paddingTop: SPACING.xs,
        // Room for the undo notice over the last row
        paddingBottom: SPACING.xl * 3,
    },
    displayOptions: {
        ...common.row,
        flexWrap: 'wrap',
        gap: SPACING.sm,
        marginTop: SPACING.sm,
        marginHorizontal: SPACING.md,
    },
    // A passage's name above its verse cards, with listen and remove at the end
    passage: {
        ...common.row,
        marginTop: SPACING.md,
        marginHorizontal: SPACING.md,
    },
    passageMain: {
        ...common.row,
        flex: 1,
        gap: SPACING.sm,
        minHeight: 44,
    },
    passageTitle: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '700',
        color: theme.primary,
    },
    addButtons: {
        gap: SPACING.sm,
        padding: SPACING.md,
        width: '100%',
        maxWidth: 420,
        alignSelf: 'center',
    },

    emptyIcon: {
        width: 56,
        height: 56,
        borderRadius: 28,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.accent + '1A',
        marginBottom: SPACING.md,
    },
    emptyTitle: {
        ...common.title,
        textAlign: 'center',
        marginBottom: SPACING.sm,
    },
    emptyText: {
        ...common.smallText,
        fontSize: FONT_SIZES.small + 2,
        lineHeight: (FONT_SIZES.small + 2) * 1.5,
        textAlign: 'center',
        maxWidth: 320,
    },
});
