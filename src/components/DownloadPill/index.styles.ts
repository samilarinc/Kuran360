import { StyleSheet } from 'react-native';
import { SHADOW } from '@msarinc/ui';
import { FONT_SIZES, SPACING, Theme, RADIUS } from '@/theme';

export const createStyles = (theme: Theme) => StyleSheet.create({
    pill: {
        maxWidth: '70%',
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        backgroundColor: theme.primary,
        paddingVertical: SPACING.sm,
        paddingHorizontal: SPACING.md,
        borderRadius: RADIUS.xl,
        ...SHADOW.md,
    },
    pillFailed: {
        backgroundColor: theme.error,
    },
    percent: {
        color: theme.headerText,
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
        fontVariant: ['tabular-nums'],
    },
    label: {
        flexShrink: 1,
        color: theme.headerText,
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
    },
});
