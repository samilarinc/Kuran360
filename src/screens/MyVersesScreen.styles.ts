import { StyleSheet } from 'react-native';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';
import type { CommonStyles } from '@/contexts/ThemeContext';

export const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    list: {
        width: '100%',
        maxWidth: 640,
        alignSelf: 'center',
        paddingHorizontal: SPACING.md,
        paddingBottom: SPACING.xl * 2,
    },
    // Rows lie on the page itself, without a card
    row: {
        ...common.listRow,
        paddingHorizontal: SPACING.xs,
        gap: SPACING.md,
    },
    // Tall enough for the circumflex over a capital, which a clipped text (numberOfLines) would cut
    name: {
        ...common.textStrong,
        flex: 1,
        lineHeight: FONT_SIZES.medium * 1.5,
    },
    addRow: {
        ...common.textStrong,
        color: theme.iconPrimary,
    },

    // The empty section: an illuminated page frame still waiting for its verses
    frame: {
        marginTop: SPACING.sm,
        padding: 4,
        borderWidth: 1.5,
        borderColor: theme.accent + '99',
        borderRadius: RADIUS.md,
        backgroundColor: theme.cardBackground,
    },
    frameInner: {
        alignItems: 'center',
        gap: SPACING.md,
        paddingVertical: SPACING.xl,
        borderWidth: 1,
        borderColor: theme.accent + '40',
        borderRadius: RADIUS.md - 4,
    },
    frameMark: {
        width: 64,
        height: 64,
    },
    // Over the star
    framePlus: {
        ...StyleSheet.absoluteFillObject,
        alignItems: 'center',
        justifyContent: 'center',
    },
    frameText: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        color: theme.text,
    },
});
