import { StyleSheet } from 'react-native';
import { FONT_SIZES, SPACING, Theme } from '@/theme';

const STEP_BUTTON_SIZE = 44;
const CHIP_HEIGHT = 36;

export const createStyles = (theme: Theme) => StyleSheet.create({
    header: {
        paddingTop: SPACING.sm,
        borderBottomColor: theme.border,
    },
    body: {
        padding: SPACING.md,
        gap: SPACING.md,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: SPACING.sm,
        minHeight: 60,
        paddingHorizontal: SPACING.md,
        paddingVertical: SPACING.sm,
    },
    rowDivider: {
        height: StyleSheet.hairlineWidth,
        marginLeft: SPACING.md,
        backgroundColor: theme.border,
    },
    rowLabel: {
        flexShrink: 1,
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        color: theme.text,
    },
    rowControls: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
    },
    stepper: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.xs,
    },
    stepButton: {
        width: STEP_BUTTON_SIZE,
        height: STEP_BUTTON_SIZE,
        borderRadius: STEP_BUTTON_SIZE / 2,
        borderWidth: 1,
        borderColor: theme.border,
        backgroundColor: theme.surface,
        alignItems: 'center',
        justifyContent: 'center',
    },
    stepButtonPressed: {
        backgroundColor: theme.iconPrimary + '1A',
    },
    stepButtonDisabled: {
        opacity: 0.35,
    },
    // Filled ink green with a gilded icon while chosen, like a chosen segment
    stepButtonActive: {
        backgroundColor: theme.featured,
        borderColor: theme.featuredBorder,
    },
    stepValue: {
        minWidth: 44,
        textAlign: 'center',
        fontSize: FONT_SIZES.large,
        fontWeight: '700',
        color: theme.text,
        fontVariant: ['tabular-nums'],
    },
    // Quick range choices under the steppers
    chips: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: SPACING.sm,
        paddingHorizontal: SPACING.md,
        paddingBottom: SPACING.md,
    },
    chip: {
        minHeight: CHIP_HEIGHT,
        paddingHorizontal: SPACING.md,
        borderRadius: CHIP_HEIGHT / 2,
        borderWidth: 1,
        borderColor: theme.border,
        alignItems: 'center',
        justifyContent: 'center',
    },
    chipActive: {
        backgroundColor: theme.featured,
        borderColor: theme.featuredBorder,
    },
    chipText: {
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
        color: theme.textSecondary,
    },
    chipTextActive: {
        color: theme.featuredText,
    },
    summary: {
        textAlign: 'center',
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
        color: theme.textSecondary,
    },
    actions: {
        gap: SPACING.xs,
    },
});
