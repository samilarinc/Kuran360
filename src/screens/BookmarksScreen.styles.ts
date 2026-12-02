import { StyleSheet } from 'react-native';
import { CommonStyles } from '@/theme/common.styles';
import { FONT_SIZES, SPACING, Theme } from '@/theme';
import { TRANSLATION_FONT_FAMILY } from '@/constants/fonts';

export const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    content: {
        padding: SPACING.md,
        gap: SPACING.md,
        // Room for the undo notice over the last row
        paddingBottom: SPACING.xl * 3,
    },
    filterRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
    },
    count: {
        ...common.smallText,
        flex: 1,
        marginLeft: SPACING.xs,
    },
    pills: {
        flexDirection: 'row',
        gap: SPACING.xs,
    },
    noResults: {
        marginTop: SPACING.lg,
    },

    // One saved verse: reference, a bit of the verse, the note; edit and remove at the end
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingLeft: SPACING.md,
        paddingRight: SPACING.sm + SPACING.xs,
    },
    rowDivider: {
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: theme.border,
    },
    rowMain: {
        flex: 1,
        paddingVertical: SPACING.sm + SPACING.xs,
        gap: SPACING.xs,
    },
    rowTitle: {
        ...common.textStrong,
    },
    // The verse in the reading serif, like the translations
    snippet: {
        fontFamily: TRANSLATION_FONT_FAMILY,
        fontSize: FONT_SIZES.small + 2,
        lineHeight: (FONT_SIZES.small + 2) * 1.5,
        color: theme.text,
    },
    note: {
        marginTop: 2,
    },
    rowActions: {
        flexDirection: 'row',
        alignItems: 'center',
        marginLeft: SPACING.xs,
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
