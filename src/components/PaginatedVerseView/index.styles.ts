import { StyleSheet } from 'react-native';
import { FONT_SIZES, SPACING, Theme, RADIUS } from '@/theme';
import { shadow } from '@msarinc/ui';

export const createStyles = (theme: Theme) => StyleSheet.create({
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: SPACING.md,
        paddingVertical: SPACING.sm,
        backgroundColor: theme.cardBackground,
        borderBottomWidth: 1,
        borderBottomColor: theme.border,
    },
    navButton: {
        paddingVertical: SPACING.xs,
        paddingHorizontal: SPACING.sm,
        borderRadius: RADIUS.sm,
        backgroundColor: theme.primary,
        minWidth: 80,
    },
    navButtonDisabled: {
        backgroundColor: theme.textSecondary + '30',
    },
    navButtonText: {
        color: theme.headerText,
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
        textAlign: 'center',
    },
    navButtonTextDisabled: {
        color: theme.textSecondary,
    },
    // The verse number opens the go-to-verse list: an ink-green pill with a gilded rule under it
    verseNumberButton: {
        alignItems: 'center',
        paddingVertical: SPACING.sm,
        paddingHorizontal: SPACING.md,
        borderRadius: RADIUS.md,
        backgroundColor: theme.primary,
        borderBottomWidth: 2,
        borderBottomColor: theme.accent,
        ...shadow({ opacity: 0.15, radius: 4, offset: { width: 0, height: 2 }, elevation: 3 }),
    },
    verseNumberButtonText: {
        fontSize: FONT_SIZES.large,
        fontWeight: 'bold',
        color: theme.headerText,
    },
    verseTotal: {
        fontSize: FONT_SIZES.small + 2,
        fontWeight: '400',
        color: theme.headerText,
        opacity: 0.75,
    },
    contentContainer: {
        flex: 1,
        overflow: 'hidden', // Prevent content from showing outside bounds during animation
    },
    // Width is set in the component, to cover the verses rendered on the strip
    animatedContainer: {
        flex: 1,
    },
    verseSlot: {
        position: 'absolute',
        top: 0,
        bottom: 0,
    },
    scrollContent: {
        padding: SPACING.md,
        minHeight: '100%',
        justifyContent: 'center',
    },
    emptyVerseContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: SPACING.lg,
    },
    pageIndicator: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        paddingVertical: SPACING.md,
        backgroundColor: theme.cardBackground,
    },
    dot: {
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: theme.textSecondary + '40',
        marginHorizontal: 4,
    },
    activeDot: {
        backgroundColor: theme.primary,
        width: 12,
        height: 12,
        borderRadius: 6,
    },
    ellipsis: {
        color: theme.textSecondary,
        fontSize: FONT_SIZES.small,
        marginHorizontal: 4,
        lineHeight: 12,
    },
});
