import { StyleSheet } from 'react-native';
import { FONT_SIZES, SPACING, Theme } from '@/theme';

const TAP_SIZE = 44;

export const createStyles = (theme: Theme) => StyleSheet.create({
    header: {
        paddingTop: SPACING.sm,
        borderBottomColor: theme.border,
    },
    // The settings scroll inside the sheet's height cap
    scroll: {
        flexGrow: 0,
        flexShrink: 1,
    },
    body: {
        paddingBottom: SPACING.sm,
    },
    // What plays: its title (tap to open the verse) and its state, stop beside them
    nowPlaying: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.md,
        paddingHorizontal: SPACING.md,
        paddingVertical: SPACING.sm,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: theme.border,
    },
    nowInfo: {
        flex: 1,
        minWidth: 0,
        minHeight: TAP_SIZE,
        justifyContent: 'center',
    },
    nowTitle: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        color: theme.text,
    },
    nowStatus: {
        fontSize: FONT_SIZES.small,
        color: theme.textSecondary,
    },
    section: {
        paddingTop: SPACING.md,
    },
    inset: {
        paddingHorizontal: SPACING.md,
        paddingBottom: SPACING.sm,
    },
    // Two-word names on two lines, with room below for the gilded rule
    modeSegment: {
        paddingHorizontal: 2,
        paddingTop: SPACING.sm,
        paddingBottom: SPACING.sm + SPACING.xs,
    },
    // A row that opens another sheet: its name, the current value, a chevron
    linkRow: {
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: TAP_SIZE + SPACING.sm,
        paddingHorizontal: SPACING.md,
        gap: SPACING.sm,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: theme.border + '30',
    },
    linkMain: {
        flex: 1,
        minWidth: 0,
        minHeight: TAP_SIZE,
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
    },
    linkLabel: {
        fontSize: FONT_SIZES.medium,
        color: theme.text,
    },
    linkValue: {
        flex: 1,
        minWidth: 0,
        textAlign: 'right',
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
        color: theme.textSecondary,
    },
    repeatClose: {
        width: TAP_SIZE,
        height: TAP_SIZE,
        alignItems: 'center',
        justifyContent: 'center',
    },
});
