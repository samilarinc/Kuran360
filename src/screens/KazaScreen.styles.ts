import { StyleSheet } from 'react-native';
import { Theme, SPACING, RADIUS, FONT_SIZES } from '@/theme';
import type { CommonStyles } from '@/contexts/ThemeContext';

const STEP = 36;

export const createStyles = (theme: Theme, common: CommonStyles) =>
    StyleSheet.create({
        content: {
            width: '100%',
            maxWidth: 640,
            alignSelf: 'center',
            paddingHorizontal: SPACING.lg,
            paddingTop: SPACING.md,
            paddingBottom: SPACING.xl,
        },
        // The ink-green card with what is owed, split by a gilded rule like the segmented control's
        summary: {
            flexDirection: 'row',
            alignItems: 'center',
            borderRadius: RADIUS.lg,
            paddingVertical: SPACING.lg,
            marginBottom: SPACING.lg,
            backgroundColor: theme.featured,
        },
        summaryPart: {
            flex: 1,
            alignItems: 'center',
        },
        summaryNumber: {
            fontSize: 40,
            lineHeight: 46,
            fontWeight: '700',
            fontVariant: ['tabular-nums'],
            color: theme.featuredText,
        },
        summaryLabel: {
            fontSize: FONT_SIZES.small,
            marginTop: 2,
            color: theme.featuredText,
            opacity: 0.8,
        },
        summaryRule: {
            width: 2,
            alignSelf: 'stretch',
            marginVertical: SPACING.xs,
            borderRadius: 1,
            backgroundColor: theme.featuredIcon,
        },
        row: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.sm,
            paddingHorizontal: SPACING.md,
            paddingVertical: SPACING.sm + 2,
        },
        rowDivider: {
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: theme.border,
        },
        iconWrap: {
            width: 32,
            height: 32,
            borderRadius: RADIUS.sm,
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: SPACING.xs,
        },
        countButton: {
            minWidth: 56,
            paddingVertical: SPACING.xs,
            paddingHorizontal: SPACING.sm,
            borderRadius: RADIUS.sm,
            alignItems: 'flex-end',
        },
        count: {
            fontSize: FONT_SIZES.large,
            fontWeight: '700',
            fontVariant: ['tabular-nums'],
            color: theme.text,
        },
        countZero: {
            color: theme.textSecondary,
            fontWeight: '500',
        },
        stepButton: {
            width: STEP,
            height: STEP,
            borderRadius: STEP / 2,
            borderWidth: 1,
            borderColor: theme.border,
            alignItems: 'center',
            justifyContent: 'center',
        },
        addButton: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: SPACING.xs,
            marginTop: SPACING.sm,
            marginBottom: SPACING.lg,
        },
        footnote: {
            ...common.smallText,
            marginTop: SPACING.md,
            marginHorizontal: SPACING.xs,
        },
        modal: {
            width: '90%',
            maxWidth: 420,
        },
        bigInput: {
            fontSize: 28,
            fontWeight: '700',
            textAlign: 'center',
            marginBottom: SPACING.md,
        },
        fields: {
            flexDirection: 'row',
            gap: SPACING.sm,
        },
        preview: {
            ...common.text,
            marginTop: SPACING.md,
            marginBottom: SPACING.sm,
        },
    });
