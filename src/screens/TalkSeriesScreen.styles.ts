import { StyleSheet } from 'react-native';
import { Theme, SPACING, RADIUS, FONT_SIZES } from '@/theme';
import { TRANSLATION_FONT_FAMILY } from '@/constants/fonts';
import type { CommonStyles } from '@/contexts/ThemeContext';

/** The notebook's margin, wide enough for 1:23:45 */
const MARGIN_WIDTH = 64;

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
        // The binding around what plays: the main menu's featured green, so watching reads as the app's own page
        cover: {
            borderRadius: RADIUS.lg,
            overflow: 'hidden',
            backgroundColor: theme.featured,
            borderWidth: 1,
            borderColor: theme.featuredBorder,
            marginBottom: SPACING.lg,
        },
        player: {
            borderRadius: 0,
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
            padding: SPACING.md,
            paddingBottom: SPACING.md + 2,
            gap: SPACING.xs,
        },
        episode: {
            fontSize: FONT_SIZES.small,
            fontWeight: '600',
            fontVariant: ['tabular-nums'],
            color: theme.featuredIcon,
        },
        videoTitle: {
            fontSize: FONT_SIZES.large,
            fontWeight: '700',
            lineHeight: 26,
            color: theme.featuredText,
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
            minHeight: 40,
            borderRadius: RADIUS.xl,
            borderWidth: 1,
            borderColor: theme.featuredMuted + '66',
        },
        // Watched turns the chip to gilding on the green cover
        chipOn: {
            backgroundColor: theme.featuredIcon,
            borderColor: theme.featuredIcon,
        },
        chipText: {
            fontSize: FONT_SIZES.small,
            fontWeight: '600',
            color: theme.featuredText,
        },
        chipTextOn: {
            color: theme.featured,
        },
        // ----- Notebook: a margin of moments, a gilded margin rule, ruled lines in the reading serif -----
        // A sheet of paper in the card color, no vertical padding: the gilded margin rule runs from its top edge to its bottom
        notebook: {
            marginBottom: SPACING.lg,
            borderRadius: RADIUS.lg,
            borderWidth: 1,
            borderColor: theme.border,
            overflow: 'hidden',
            backgroundColor: theme.cardBackground,
        },
        line: {
            flexDirection: 'row',
            alignItems: 'stretch',
        },
        margin: {
            width: MARGIN_WIDTH,
            paddingTop: SPACING.sm + 3,
            paddingRight: SPACING.sm,
            alignItems: 'flex-end',
        },
        stampText: {
            fontSize: FONT_SIZES.small,
            fontWeight: '600',
            fontVariant: ['tabular-nums'],
            // accent, not featuredIcon: the light gold is made for the green and fades on paper
            color: theme.accent,
        },
        // The note the video has reached
        stampActive: {
            fontWeight: '800',
            color: theme.text,
        },
        // The moment a note written now would get, ticking with the video
        stampNow: {
            color: theme.textSecondary,
        },
        lineBody: {
            flex: 1,
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: SPACING.sm,
            paddingLeft: SPACING.md,
            paddingRight: SPACING.md,
            paddingVertical: SPACING.sm,
            borderLeftWidth: 1.5,
            borderLeftColor: theme.accent + '99',
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: theme.border,
        },
        // The margin rule thickens beside the note the video has reached; padding gives back the extra width
        lineBodyActive: {
            borderLeftWidth: 3,
            borderLeftColor: theme.accent,
            paddingLeft: SPACING.md - 1.5,
        },
        noteText: {
            flex: 1,
            fontFamily: TRANSLATION_FONT_FAMILY,
            fontSize: 16,
            lineHeight: 25,
            color: theme.text,
        },
        noteDelete: {
            paddingTop: 4,
        },
        // The writing line keeps its ruled line, like the notes above it
        composer: {
            alignItems: 'center',
        },
        pageFoot: {
            height: SPACING.md,
        },
        pageFootBody: {
            paddingVertical: 0,
            borderBottomWidth: 0,
        },
        noteInput: {
            flex: 1,
            minHeight: 40,
            maxHeight: 140,
            paddingVertical: SPACING.xs,
            fontFamily: TRANSLATION_FONT_FAMILY,
            fontSize: 16,
            lineHeight: 24,
            color: theme.text,
        },
        noteAdd: {
            width: 40,
            height: 40,
            borderRadius: 20,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.featured,
        },
        seriesName: {
            fontSize: FONT_SIZES.small + 1,
            lineHeight: 19,
            color: theme.featuredMuted,
        },
        // The playlist's total progress, as the header of its episode card
        progress: {
            padding: SPACING.md,
            gap: SPACING.md,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: theme.border,
        },
        progressRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.md,
        },
        progressPercent: {
            fontSize: FONT_SIZES.xlarge,
            fontWeight: '700',
            color: theme.accent,
            fontVariant: ['tabular-nums'],
        },
        progressText: {
            fontSize: FONT_SIZES.small + 1,
            color: theme.text,
        },
        progressLeft: {
            fontSize: FONT_SIZES.small + 1,
            color: theme.textSecondary,
        },
        progressBar: {
            height: 6,
            borderRadius: 3,
            backgroundColor: theme.border,
            overflow: 'hidden',
        },
        progressFill: {
            height: '100%',
            borderRadius: 3,
            backgroundColor: theme.accent,
        },
        // One segment per video, its width its running time
        segments: {
            flexDirection: 'row',
            gap: 2,
            height: 8,
        },
        segment: {
            flexBasis: 0,
            minWidth: 2,
            borderRadius: 2,
            overflow: 'hidden',
            backgroundColor: theme.border,
        },
        // The video playing, outlined so the bar also says where in the playlist you are
        segmentPlaying: {
            borderWidth: 1,
            borderColor: theme.primary,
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
            borderLeftWidth: 3,
            borderLeftColor: theme.accent,
            paddingLeft: SPACING.md - 3,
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
    });
