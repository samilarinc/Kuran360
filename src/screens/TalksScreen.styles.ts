import { StyleSheet } from 'react-native';
import { Theme, SPACING, RADIUS, FONT_SIZES } from '@/theme';
import type { CommonStyles } from '@/contexts/ThemeContext';

export const createStyles = (theme: Theme, common: CommonStyles) =>
    StyleSheet.create({
        content: {
            width: '100%',
            maxWidth: 760,
            alignSelf: 'center',
            paddingHorizontal: SPACING.lg,
            paddingTop: SPACING.md,
            paddingBottom: SPACING.xl,
        },
        addRow: {
            flexDirection: 'row',
            alignItems: 'stretch',
            gap: SPACING.sm,
        },
        addInput: {
            flex: 1,
            marginBottom: 0,
        },
        addButton: {
            minWidth: 72,
            justifyContent: 'center',
            alignItems: 'center',
        },
        error: {
            ...common.smallText,
            color: theme.error,
            marginTop: SPACING.sm,
            marginHorizontal: SPACING.xs,
        },
        loading: {
            marginTop: SPACING.xl,
        },
        empty: {
            alignItems: 'center',
            gap: SPACING.sm,
            paddingHorizontal: SPACING.lg,
            paddingVertical: SPACING.xl * 1.5,
        },
        emptyText: {
            maxWidth: 360,
            lineHeight: 20,
        },
        list: {
            marginTop: SPACING.lg,
            gap: SPACING.sm,
        },
        card: {
            ...common.groupCard,
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.md,
            padding: SPACING.sm,
            paddingRight: SPACING.md,
        },
        thumb: {
            width: 112,
            aspectRatio: 16 / 9,
            borderRadius: RADIUS.sm,
            backgroundColor: theme.border,
        },
        cardBody: {
            flex: 1,
            gap: 4,
        },
        meta: {
            fontSize: FONT_SIZES.small,
            color: theme.textSecondary,
        },
        bar: {
            marginTop: 2,
        },
    });
