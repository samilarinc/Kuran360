import { StyleSheet } from 'react-native';
import { SHADOW } from '@msarinc/ui';
import { SPACING, Theme, FONT_SIZES, RADIUS } from '@/theme';
import type { CommonStyles } from '@/contexts/ThemeContext';
import { TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';

export const createStyles = (theme: Theme, common: CommonStyles) => {

    return StyleSheet.create({
        // Extended: says what it makes, and sits clear of the last row
        fab: {
            position: 'absolute',
            right: SPACING.lg,
            bottom: SPACING.lg,
            height: 52,
            paddingLeft: SPACING.md,
            paddingRight: SPACING.lg,
            gap: SPACING.sm,
            flexDirection: 'row',
            borderRadius: 26,
            justifyContent: 'center',
            alignItems: 'center',
            ...SHADOW.md,
            zIndex: 100,
            backgroundColor: theme.primary,
        },
        fabText: {
            fontSize: FONT_SIZES.medium,
            fontWeight: '600',
            color: theme.headerText,
        },
        listContent: {
            paddingBottom: 96,
        },
        personalBlock: {
            marginBottom: SPACING.md,
        },
        // Shared hatims read as one list: rows joined into a single card, like common.groupCard
        groupRow: {
            paddingHorizontal: SPACING.lg,
            paddingVertical: SPACING.md,
            backgroundColor: theme.cardBackground,
            borderLeftWidth: 1,
            borderRightWidth: 1,
            borderColor: theme.border,
        },
        groupRowFirst: {
            borderTopWidth: 1,
            borderTopLeftRadius: RADIUS.lg,
            borderTopRightRadius: RADIUS.lg,
        },
        groupRowDivider: {
            borderTopWidth: StyleSheet.hairlineWidth,
        },
        groupRowLast: {
            borderBottomWidth: 1,
            borderBottomLeftRadius: RADIUS.lg,
            borderBottomRightRadius: RADIUS.lg,
        },
        groupTitleRow: {
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.xs,
            marginRight: SPACING.sm,
        },
        groupTitle: {
            flexShrink: 1,
            fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
            fontSize: FONT_SIZES.medium,
            color: theme.text,
        },
        groupCount: {
            fontSize: FONT_SIZES.small,
            fontWeight: '600',
            fontVariant: ['tabular-nums'],
            color: theme.textSecondary,
        },
        groupMeta: {
            marginTop: 2,
            minHeight: 20,
        },
        groupCreator: {
            ...common.smallText,
            flex: 1,
            marginRight: SPACING.sm,
        },
        // The 30 juz of a shared hatim
        tiles: {
            flexDirection: 'row',
            gap: 2,
            marginTop: SPACING.sm,
        },
        tile: {
            flex: 1,
            height: 6,
            borderRadius: 1,
            backgroundColor: theme.border,
        },
        tileTaken: {
            backgroundColor: theme.accent + '80',
        },
        tileRead: {
            backgroundColor: theme.primary,
        },
        toggleLabel: {
            ...common.text,
            color: theme.textSecondary,
        },
        // The pace the picked end day asks for
        pitch: {
            marginTop: SPACING.sm,
            fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
            fontSize: 22,
            lineHeight: 30,
            textAlign: 'center',
            color: theme.text,
        },
        listWrapper: {
            flex: 1,
            maxWidth: 800,
            width: '100%',
            alignSelf: 'center',
        },
        webDateInput: {
            width: '100%',
            padding: 12,
            borderRadius: RADIUS.md,
            border: `1px solid ${theme.border}`,
            backgroundColor: 'transparent',
            color: theme.text,
            marginBottom: 8,
            outline: 'none',
            fontFamily: 'inherit',
            fontSize: '16px',
        } as any,
        webSelect: {
            flex: 1,
            padding: 12,
            borderRadius: RADIUS.md,
            border: `1px solid ${theme.border}`,
            backgroundColor: 'transparent',
            color: theme.text,
            outline: 'none',
            fontFamily: 'inherit',
            fontSize: '16px',
            appearance: 'auto',
        } as any,
        // Never taller than the overlay: the form scrolls inside it
        modalCard: {
            maxHeight: '100%',
        },
        dateTimeButton: {
            justifyContent: 'center',
        },
    });
};
