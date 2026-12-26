import { StyleSheet } from 'react-native';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';

const MARK = 14;

export const createStyles = (theme: Theme) => StyleSheet.create({
    enter: {
        minHeight: 64,
        marginBottom: SPACING.lg,
        borderRadius: RADIUS.lg,
    },
    enterText: {
        fontSize: FONT_SIZES.xlarge,
    },
    // The screen's one bold block while in ihram, like the main menu's surah card
    card: {
        padding: SPACING.md,
        marginBottom: SPACING.lg,
        borderRadius: RADIUS.lg,
        backgroundColor: theme.featured,
        borderWidth: 1,
        borderColor: theme.featuredBorder,
    },
    head: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'baseline',
        justifyContent: 'space-between',
        columnGap: SPACING.md,
    },
    title: {
        fontSize: FONT_SIZES.large,
        fontWeight: '700',
        color: theme.featuredText,
    },
    since: {
        fontSize: FONT_SIZES.small + 1,
        color: theme.featuredMuted,
    },
    path: {
        flexDirection: 'row',
        marginTop: SPACING.sm,
        marginHorizontal: -SPACING.sm,
    },
    node: {
        flex: 1,
        minHeight: 72,
        alignItems: 'center',
        paddingTop: SPACING.sm,
    },
    markRow: {
        alignSelf: 'stretch',
        height: 24,
        flexDirection: 'row',
        alignItems: 'center',
    },
    line: {
        flex: 1,
        height: 2,
    },
    lineWalked: {
        backgroundColor: theme.featuredIcon,
    },
    lineAhead: {
        backgroundColor: theme.featuredIconBackground,
    },
    mark: {
        width: MARK,
        height: MARK,
        marginHorizontal: 5,
        borderColor: theme.featuredMuted,
    },
    markDone: {
        borderColor: theme.featuredIcon,
        backgroundColor: theme.featuredIcon,
    },
    // Hollow and heavy, so it differs from the filled ones without relying on color
    markCurrent: {
        width: MARK + 4,
        height: MARK + 4,
        marginHorizontal: 3,
        borderWidth: 4,
        borderColor: theme.featuredIcon,
    },
    nodeText: {
        marginTop: SPACING.xs,
        // The longest name needs a little more than its fifth of a narrow phone
        marginHorizontal: -4,
        fontSize: FONT_SIZES.small,
        lineHeight: 16,
        textAlign: 'center',
        color: theme.featuredMuted,
    },
    nodeTextCurrent: {
        fontWeight: '700',
        color: theme.featuredText,
    },
    now: {
        flexDirection: 'row',
        alignItems: 'baseline',
        justifyContent: 'space-between',
        gap: SPACING.md,
        marginTop: SPACING.md,
        marginBottom: SPACING.sm,
    },
    nowText: {
        flexShrink: 1,
        fontSize: 26,
        fontWeight: '700',
        fontVariant: ['tabular-nums'],
        color: theme.featuredText,
    },
    action: {
        minHeight: 56,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: SPACING.sm,
        borderRadius: RADIUS.md,
        backgroundColor: theme.featuredIcon,
    },
    actionText: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '700',
        textAlign: 'center',
        color: theme.featured,
    },
    foot: {
        flexDirection: 'row',
        gap: SPACING.sm,
        marginTop: SPACING.sm,
    },
    footButton: {
        flex: 1,
        minHeight: 48,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: SPACING.xs,
        borderRadius: RADIUS.md,
        backgroundColor: theme.featuredIconBackground,
    },
    footText: {
        flexShrink: 1,
        fontSize: FONT_SIZES.small + 2,
        fontWeight: '600',
        textAlign: 'center',
        color: theme.featuredText,
    },
    sheetButton: {
        minHeight: 52,
    },
    sheetLinks: {
        flexDirection: 'row',
        gap: SPACING.sm,
    },
    sheetLink: {
        flex: 1,
        minHeight: 48,
        paddingHorizontal: 0,
    },
    readingTitle: {
        marginBottom: SPACING.sm,
        fontSize: FONT_SIZES.large,
        fontWeight: '700',
        color: theme.text,
    },
    missingRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.md,
        minHeight: 72,
        paddingVertical: SPACING.sm,
    },
    missingCount: {
        fontSize: FONT_SIZES.large,
        fontWeight: '700',
        fontVariant: ['tabular-nums'],
        color: theme.iconPrimary,
    },
    missingButton: {
        minHeight: 48,
    },
});
