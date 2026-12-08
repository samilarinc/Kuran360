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
        row: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.md,
            paddingVertical: SPACING.sm,
            paddingLeft: SPACING.sm,
            paddingRight: SPACING.md,
        },
        rowDivider: {
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: theme.border,
        },
        thumb: {
            width: 104,
            aspectRatio: 16 / 9,
            borderRadius: RADIUS.sm,
            backgroundColor: theme.border,
        },
        // Playlist or single video at a glance, in YouTube's own corner badge
        kindBadge: {
            position: 'absolute',
            right: 6,
            bottom: 8,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            paddingHorizontal: 7,
            paddingVertical: 3,
            borderRadius: 6,
            backgroundColor: 'rgba(0,0,0,0.75)',
        },
        kindText: {
            fontSize: 13,
            fontWeight: '700',
            color: '#fff',
            fontVariant: ['tabular-nums'],
        },
        rowBody: {
            flex: 1,
            gap: 4,
        },
        meta: {
            fontSize: FONT_SIZES.small,
            color: theme.textSecondary,
        },
        // The one last opened, in the green cover the player sits in: the picture on top, the place to continue below
        resume: {
            marginBottom: SPACING.lg,
            borderRadius: RADIUS.lg,
            overflow: 'hidden',
            borderWidth: 1,
            borderColor: theme.featuredBorder,
            backgroundColor: theme.featured,
        },
        resumeWide: {
            flexDirection: 'row',
            alignItems: 'center',
        },
        resumeThumb: {
            width: '100%',
            aspectRatio: 16 / 9,
            backgroundColor: theme.featuredIconBackground,
        },
        resumeThumbWide: {
            width: 280,
            aspectRatio: 16 / 9,
            backgroundColor: theme.featuredIconBackground,
        },
        resumeBody: {
            padding: SPACING.md,
            gap: SPACING.xs,
        },
        resumeBodyWide: {
            flex: 1,
            paddingHorizontal: SPACING.lg,
        },
        resumeLabel: {
            fontSize: FONT_SIZES.small,
            color: theme.featuredMuted,
        },
        resumeTitle: {
            fontSize: FONT_SIZES.large,
            fontWeight: '700',
            lineHeight: 26,
            color: theme.featuredText,
        },
        resumePlaceRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            marginTop: 2,
        },
        resumePlace: {
            fontSize: FONT_SIZES.small + 1,
            fontWeight: '600',
            fontVariant: ['tabular-nums'],
            color: theme.featuredIcon,
        },
        // How far it got: a gilded strip along the bottom of the picture
        strip: {
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: 3,
            borderBottomLeftRadius: RADIUS.sm,
            borderBottomRightRadius: RADIUS.sm,
            overflow: 'hidden',
            backgroundColor: 'rgba(0,0,0,0.35)',
        },
        stripFill: {
            height: '100%',
            backgroundColor: theme.featuredIcon,
        },
        adder: {
            padding: SPACING.sm,
        },
        adderInCard: {
            backgroundColor: theme.background,
        },
        contentEmpty: {
            flexGrow: 1,
        },
        // Sits a little above the true middle so it reads as centered with the keyboard and header in play
        emptyAdder: {
            flex: 1,
            justifyContent: 'center',
            paddingBottom: '20%',
        },
        emptyNote: {
            ...common.smallText,
            color: theme.textSecondary,
            textAlign: 'center',
            marginTop: SPACING.md,
        },
        listHeader: {
            flexDirection: 'row',
            justifyContent: 'flex-end',
            marginBottom: SPACING.xs,
        },
        editToggle: {
            fontSize: FONT_SIZES.small + 1,
            fontWeight: '600',
            color: theme.iconPrimary,
            padding: SPACING.xs,
        },
        removeButton: {
            width: 40,
            height: 40,
            alignItems: 'center',
            justifyContent: 'center',
        },
        adderOpen: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.md,
            minHeight: 52,
            paddingVertical: SPACING.sm,
            paddingLeft: SPACING.sm,
            paddingRight: SPACING.md,
        },
        // Same width as a row's picture, so the add row lines up with the list above it
        adderIcon: {
            width: 104,
            alignItems: 'center',
        },
        adderOpenText: {
            fontSize: 15,
            fontWeight: '600',
            color: theme.iconPrimary,
        },
    });
