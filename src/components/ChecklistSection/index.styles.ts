import { StyleSheet } from 'react-native';
import { SPACING, FONT_SIZES, LINE_HEIGHTS, RADIUS, Theme } from '@/theme';

export const STOP = 44;
export const TOUCH_MIN = 44;
/** Checkboxes, group icons and the add sign share this column, so every label starts on one line */
const LEAD = 24;
const ROW_MIN = 48;

export const createStyles = (theme: Theme) => {
    // Only colors the browser's own keyboard focus ring, and keeps it inside cards that clip their overflow
    const focusRing = { outlineColor: theme.accent, outlineOffset: -3 };

    return StyleSheet.create({
        section: {
            marginBottom: SPACING.xl,
        },
        header: {
            flexDirection: 'row',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            gap: SPACING.sm,
        },
        headerTitle: {
            flexShrink: 1,
        },
        left: {
            fontSize: FONT_SIZES.medium,
            fontWeight: '600',
            color: theme.text,
        },
        leftDone: {
            color: theme.accent,
        },

        // The way to go: one stop per group, joined by a line that turns gold between finished stops
        route: {
            flexDirection: 'row',
            maxWidth: 520,
            marginTop: SPACING.md,
            marginBottom: SPACING.lg,
        },
        stop: {
            flex: 1,
            alignItems: 'center',
            gap: SPACING.xs,
            borderRadius: RADIUS.sm,
            ...focusRing,
            outlineOffset: 0,
        },
        // From the edge of the previous stop's ring to the edge of this one's
        stopLine: {
            position: 'absolute',
            top: STOP / 2 - 1,
            left: '-50%',
            right: '50%',
            height: 2,
            marginHorizontal: STOP / 2 + 4,
            backgroundColor: theme.border,
        },
        stopLineDone: {
            backgroundColor: theme.accent,
        },
        stopDone: {
            width: STOP,
            height: STOP,
            borderRadius: STOP / 2,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.featured,
        },
        stopText: {
            fontSize: FONT_SIZES.small,
            lineHeight: LINE_HEIGHTS.small,
            fontWeight: '600',
            textAlign: 'center',
            color: theme.textSecondary,
        },

        columns: {
            gap: SPACING.md,
        },
        columnsWide: {
            flexDirection: 'row',
            alignItems: 'flex-start',
        },
        column: {
            gap: SPACING.md,
        },
        columnWide: {
            flex: 1,
        },

        groupHead: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.md,
            minHeight: 56,
            paddingHorizontal: SPACING.md,
            borderRadius: RADIUS.lg,
            ...focusRing,
        },
        lead: {
            width: LEAD,
            alignItems: 'center',
        },
        groupLeft: {
            fontSize: FONT_SIZES.small,
            fontWeight: '600',
            color: theme.textSecondary,
        },

        rows: {
            paddingBottom: SPACING.sm,
        },
        // A link goes to the right of its item where both fit on one line, and under it where they don't
        row: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'flex-start',
        },
        // The remove button always stays beside its item
        rowFixed: {
            flexWrap: 'nowrap',
            alignItems: 'center',
        },
        tick: {
            flexGrow: 1,
            flexShrink: 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.md,
            minHeight: ROW_MIN,
            paddingHorizontal: SPACING.md,
            paddingVertical: SPACING.sm,
            borderRadius: RADIUS.sm,
            ...focusRing,
        },
        // Draws a link that wrapped under the item closer to it than to the next item; no effect on one line
        tickWithLinks: {
            marginBottom: -14,
        },
        box: {
            width: LEAD,
            height: LEAD,
            borderRadius: 6,
            borderWidth: 1.5,
            alignItems: 'center',
            justifyContent: 'center',
            borderColor: theme.textSecondary,
        },
        // Finished items step back: the tick is gilded on a pale tint, the label fades
        boxDone: {
            borderColor: 'transparent',
            backgroundColor: theme.accent + '24',
        },
        labelWrap: {
            flexShrink: 1,
        },
        label: {
            fontSize: FONT_SIZES.medium,
            lineHeight: 22,
            color: theme.text,
        },
        labelDone: {
            color: theme.textSecondary,
        },

        // Under its item a link starts at the label's edge
        links: {
            flexDirection: 'row',
            marginVertical: (ROW_MIN - TOUCH_MIN) / 2,
            paddingLeft: SPACING.md + LEAD + SPACING.md - SPACING.sm,
            paddingRight: SPACING.sm,
        },
        link: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            minHeight: TOUCH_MIN,
            paddingHorizontal: SPACING.sm,
            borderRadius: RADIUS.sm,
            ...focusRing,
        },
        linkText: {
            fontSize: 14,
            fontWeight: '600',
            color: theme.iconPrimary,
        },
        remove: {
            width: TOUCH_MIN,
            height: TOUCH_MIN,
            marginRight: SPACING.xs,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: RADIUS.sm,
            ...focusRing,
        },

        addRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.md,
            minHeight: 56,
            paddingLeft: SPACING.md,
            paddingRight: SPACING.sm,
        },
        addInput: {
            flex: 1,
            minWidth: 0,
            height: TOUCH_MIN,
            paddingVertical: 0,
            // Room for the focus ring while the text stays on the labels' line
            marginLeft: -SPACING.sm,
            paddingHorizontal: SPACING.sm,
            fontSize: FONT_SIZES.medium,
            color: theme.text,
            outlineColor: theme.accent,
        },
        addButton: {
            minHeight: TOUCH_MIN,
            justifyContent: 'center',
            paddingHorizontal: SPACING.md,
            borderRadius: RADIUS.sm,
            backgroundColor: theme.primary,
            ...focusRing,
        },
        addButtonText: {
            fontSize: 14,
            fontWeight: '600',
            color: theme.headerText,
        },
    });
};
