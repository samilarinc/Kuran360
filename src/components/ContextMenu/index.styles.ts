import { StyleSheet } from 'react-native';
import { SHADOW } from '@msarinc/ui';
import { FONT_SIZES, SPACING, Theme } from '@/theme';

export const MENU_MIN_WIDTH = 208;
const MENU_MAX_WIDTH = 288;
const ROW_HEIGHT = 36;

export const createStyles = (theme: Theme) => StyleSheet.create({
    // Floats above the page, so a deeper shadow than the group card it is built on
    menu: {
        position: 'absolute',
        minWidth: MENU_MIN_WIDTH,
        maxWidth: MENU_MAX_WIDTH,
        paddingVertical: SPACING.xs,
        ...SHADOW.md,
    },
    // Drawn once before it is placed, to measure it
    unmeasured: {
        opacity: 0,
    },
    title: {
        paddingHorizontal: SPACING.md,
        paddingTop: SPACING.xs,
        paddingBottom: SPACING.sm,
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
        color: theme.textSecondary,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm + SPACING.xs,
        minHeight: ROW_HEIGHT,
        paddingHorizontal: SPACING.md,
    },
    // The highlighted row (pointer or arrow keys): a light ink wash with a gilded rule on its leading edge
    rowFocused: {
        backgroundColor: theme.primary + '12',
    },
    rowRule: {
        position: 'absolute',
        left: 0,
        top: SPACING.xs,
        bottom: SPACING.xs,
        width: 2,
        borderRadius: 1,
        backgroundColor: theme.accent,
    },
    label: {
        flexShrink: 1,
        fontSize: FONT_SIZES.medium - 1,
        color: theme.text,
    },
    separator: {
        height: StyleSheet.hairlineWidth,
        marginVertical: SPACING.xs,
        backgroundColor: theme.border,
    },
});
