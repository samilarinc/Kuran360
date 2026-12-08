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
        missing: {
            marginTop: SPACING.xl,
        },
        player: {
            borderRadius: RADIUS.md,
        },
        // In place of the player when YouTube won't play the video here
        blocked: {
            width: '100%',
            aspectRatio: 16 / 9,
            overflow: 'hidden',
            alignItems: 'center',
            justifyContent: 'center',
            gap: SPACING.md,
            padding: SPACING.lg,
            backgroundColor: '#000',
        },
        blockedImage: {
            ...StyleSheet.absoluteFillObject,
            opacity: 0.55,
        },
        blockedShade: {
            ...StyleSheet.absoluteFillObject,
            backgroundColor: 'rgba(0,0,0,0.45)',
        },
        blockedText: {
            fontSize: FONT_SIZES.medium,
            lineHeight: 22,
            fontWeight: '600',
            textAlign: 'center',
            color: '#fff',
        },
        blockedButton: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.sm,
            minHeight: 44,
            paddingHorizontal: SPACING.md,
            borderRadius: RADIUS.md,
            backgroundColor: theme.featured,
        },
        blockedButtonText: {
            fontSize: 15,
            fontWeight: '600',
            color: theme.featuredText,
        },
        nowPlaying: {
            paddingTop: SPACING.md,
            paddingBottom: SPACING.lg,
            gap: SPACING.xs,
        },
        episode: {
            fontSize: FONT_SIZES.small,
            fontWeight: '600',
            color: theme.primary,
        },
        videoTitle: {
            fontSize: FONT_SIZES.large,
            fontWeight: '700',
            lineHeight: 26,
            color: theme.text,
        },
        actions: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: SPACING.sm,
            marginTop: SPACING.sm,
        },
        chip: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: SPACING.md,
            paddingVertical: SPACING.sm,
            borderRadius: RADIUS.xl,
            borderWidth: 1,
            borderColor: theme.border,
        },
        chipOn: {
            backgroundColor: theme.featured,
            borderColor: theme.featured,
        },
        chipText: {
            fontSize: FONT_SIZES.small,
            fontWeight: '600',
            color: theme.text,
        },
        chipTextOn: {
            color: theme.featuredText,
        },
        notes: {
            padding: SPACING.md,
            gap: SPACING.sm,
            marginBottom: SPACING.lg,
        },
        noteInputRow: {
            flexDirection: 'row',
            alignItems: 'flex-end',
            gap: SPACING.sm,
        },
        noteInput: {
            flex: 1,
            minHeight: 44,
            maxHeight: 120,
            marginBottom: 0,
        },
        noteAdd: {
            justifyContent: 'center',
            alignItems: 'center',
        },
        noteHint: {
            fontSize: FONT_SIZES.small,
            color: theme.textSecondary,
        },
        note: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: SPACING.sm,
            paddingTop: SPACING.sm,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: theme.border,
        },
        // The note's moment, gilded like the app's other markers; tapping it jumps there
        stamp: {
            paddingHorizontal: SPACING.sm,
            paddingVertical: 2,
            borderRadius: RADIUS.sm,
            backgroundColor: theme.featuredIcon + '26',
        },
        stampText: {
            fontSize: FONT_SIZES.small,
            fontWeight: '700',
            fontVariant: ['tabular-nums'],
            color: theme.text,
        },
        listHeader: {
            flexDirection: 'row',
            alignItems: 'center',
        },
        refresh: {
            padding: SPACING.xs,
            marginBottom: SPACING.sm,
        },
        partial: {
            ...common.smallText,
            marginBottom: SPACING.sm,
            marginHorizontal: SPACING.xs,
        },
        item: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.sm,
            paddingHorizontal: SPACING.md,
            paddingVertical: SPACING.sm,
        },
        itemDivider: {
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: theme.border,
        },
        itemPlaying: {
            backgroundColor: theme.primary + '14',
        },
        itemNumber: {
            width: 24,
            textAlign: 'right',
            fontSize: FONT_SIZES.small,
            fontVariant: ['tabular-nums'],
            color: theme.textSecondary,
        },
        itemNumberPlaying: {
            color: theme.primary,
            fontWeight: '700',
        },
        itemThumb: {
            width: 80,
            aspectRatio: 16 / 9,
            borderRadius: RADIUS.sm,
            backgroundColor: theme.border,
        },
        itemThumbDone: {
            opacity: 0.5,
        },
        itemTitleDone: {
            color: theme.textSecondary,
        },
        itemMeta: {
            fontSize: FONT_SIZES.small,
            fontVariant: ['tabular-nums'],
            color: theme.textSecondary,
            marginTop: 2,
        },
        check: {
            width: 24,
            height: 24,
            borderRadius: 12,
            borderWidth: 1.5,
            borderColor: theme.border,
            alignItems: 'center',
            justifyContent: 'center',
        },
        checkOn: {
            backgroundColor: theme.featured,
            borderColor: theme.featured,
        },
        removeRow: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: SPACING.xs,
            marginTop: SPACING.xl,
            padding: SPACING.sm,
        },
        removeText: {
            fontSize: FONT_SIZES.small,
            fontWeight: '600',
            color: theme.error,
        },
    });
