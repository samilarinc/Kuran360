import { StyleSheet } from 'react-native';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';
import type { CommonStyles } from '@/contexts/ThemeContext';
import { TRANSLATION_FONT_FAMILY, TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';

export const CONTENT_MAX_WIDTH = 720;
/** The star that marks every step on the thread */
export const STAR = 16;
/** The bigger star where the thread passes today */
export const TODAY_STAR = 26;
const RAIL = 2;
// The thread runs through the stars' centres; text starts past them
const RAIL_LEFT = STAR / 2 - RAIL / 2;
const TEXT_LEFT = STAR + SPACING.md;

export const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    content: {
        width: '100%',
        maxWidth: CONTENT_MAX_WIDTH,
        alignSelf: 'center',
        paddingHorizontal: SPACING.lg,
        paddingTop: SPACING.md,
        paddingBottom: SPACING.xl * 2,
    },

    // ----- Hero: the one bold block, with the whole road as a bar -----
    hero: {
        backgroundColor: theme.featured,
        borderColor: theme.featuredBorder,
        borderWidth: 1,
        borderRadius: RADIUS.lg,
        padding: SPACING.lg,
        marginBottom: SPACING.lg,
    },
    heroTitle: {
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: 28,
        lineHeight: 34,
        color: theme.featuredText,
    },
    heroText: {
        fontFamily: TRANSLATION_FONT_FAMILY,
        fontSize: FONT_SIZES.medium,
        lineHeight: 25,
        color: theme.featuredMuted,
        marginTop: SPACING.sm,
        maxWidth: 520,
    },
    journey: {
        marginTop: SPACING.lg,
    },
    journeyBar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        height: 28,
    },
    journeySegment: {
        height: 10,
        borderRadius: 3,
        backgroundColor: theme.featuredMuted,
        opacity: 0.4,
    },
    journeySegmentCurrent: {
        backgroundColor: theme.featuredIcon,
        opacity: 1,
    },
    journeyAhead: {
        height: 10,
        borderRadius: 3,
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: theme.featuredIcon,
    },
    journeyToday: {
        position: 'absolute',
        top: 14 - 9,
        marginLeft: -9,
    },
    journeyLabels: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginTop: 2,
    },
    journeyLabel: {
        fontSize: FONT_SIZES.small,
        color: theme.featuredMuted,
    },
    journeyNow: {
        fontSize: 14,
        color: theme.featuredText,
        marginTop: SPACING.sm,
    },
    journeyNowName: {
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        color: theme.featuredIcon,
    },

    // ----- Topic filter -----
    filters: {
        gap: SPACING.sm,
        paddingBottom: SPACING.xs,
    },
    filtersScroll: {
        marginHorizontal: -SPACING.lg,
        marginBottom: SPACING.lg,
    },
    filtersInner: {
        paddingHorizontal: SPACING.lg,
    },
    // Wide screens: every topic in view, wrapped
    filtersWrap: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        marginBottom: SPACING.lg,
    },
    filter: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        minHeight: 36,
        paddingHorizontal: 12,
        borderRadius: RADIUS.pill,
        borderWidth: 1,
        borderColor: theme.border,
        backgroundColor: theme.surface,
    },
    filterActive: {
        backgroundColor: theme.featured,
        borderColor: theme.featured,
    },
    filterText: {
        fontSize: 14,
        color: theme.text,
    },
    filterTextActive: {
        color: theme.featuredText,
        fontWeight: '600',
    },
    filterCount: {
        fontSize: FONT_SIZES.small,
        color: theme.textSecondary,
    },
    filterCountActive: {
        color: theme.featuredIcon,
    },

    sectionLabel: {
        ...common.groupLabel,
    },
    sectionNote: {
        fontSize: 14,
        lineHeight: 20,
        color: theme.textSecondary,
        marginTop: -SPACING.xs,
        marginBottom: SPACING.lg,
        marginLeft: SPACING.xs,
    },

    // ----- The thread -----
    thread: {
        position: 'relative',
        marginLeft: SPACING.xs,
    },
    // From a step's star down to the next one's
    railSegment: {
        position: 'absolute',
        left: RAIL_LEFT,
        width: RAIL,
        top: 2 + STAR / 2,
        bottom: -(2 + STAR / 2),
        backgroundColor: theme.accent,
        opacity: 0.5,
    },
    railAhead: {
        position: 'absolute',
        left: RAIL_LEFT,
        width: RAIL,
        top: STAR / 2,
        // Down to the centre of today's star, above its margin
        bottom: SPACING.xl + TODAY_STAR / 2,
    },
    item: {
        paddingLeft: TEXT_LEFT,
        paddingBottom: SPACING.lg,
    },
    star: {
        position: 'absolute',
        left: 0,
        top: 2,
    },
    itemMeta: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: SPACING.md,
        rowGap: 2,
    },
    itemDate: {
        fontSize: FONT_SIZES.small,
        color: theme.textSecondary,
    },
    itemArea: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    itemAreaText: {
        fontSize: FONT_SIZES.small,
        color: theme.textSecondary,
    },
    itemCommit: {
        fontSize: FONT_SIZES.small,
        color: theme.iconPrimary,
        fontFamily: 'monospace',
    },
    itemTitle: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        lineHeight: 22,
        color: theme.text,
        marginTop: 3,
    },
    itemDetail: {
        fontSize: 14,
        lineHeight: 21,
        color: theme.textSecondary,
        marginTop: 2,
    },

    // Plans: the thread ahead of today
    planStatus: {
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
        color: theme.accent,
    },
    planTitle: {
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: 18,
        lineHeight: 24,
        color: theme.text,
        marginTop: 1,
    },
    today: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.md - (TODAY_STAR - STAR) / 2,
        marginLeft: -(TODAY_STAR - STAR) / 2,
        marginBottom: SPACING.xl,
    },
    todayText: {
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: 18,
        color: theme.accent,
    },
    todayAlone: {
        marginLeft: SPACING.xs - (TODAY_STAR - STAR) / 2,
    },

    // ----- Phases: a framed title like a surah's in the mushaf -----
    phase: {
        marginBottom: SPACING.xl,
    },
    cartouche: {
        borderWidth: 1,
        borderColor: theme.accent,
        borderRadius: RADIUS.md,
        padding: 3,
    },
    cartoucheInner: {
        borderWidth: 1,
        borderColor: theme.accent,
        borderRadius: RADIUS.md - 3,
        paddingVertical: SPACING.md,
        paddingHorizontal: SPACING.xl + SPACING.sm,
        alignItems: 'center',
        backgroundColor: theme.surface,
    },
    cartoucheStarLeft: {
        position: 'absolute',
        left: SPACING.md,
        top: '50%',
        marginTop: -7,
    },
    cartoucheStarRight: {
        position: 'absolute',
        right: SPACING.md,
        top: '50%',
        marginTop: -7,
    },
    phaseNumber: {
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
        color: theme.accent,
    },
    phaseName: {
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: 21,
        lineHeight: 27,
        color: theme.text,
        textAlign: 'center',
        marginTop: 2,
    },
    phaseDates: {
        fontSize: 14,
        color: theme.textSecondary,
        marginTop: 2,
    },
    phaseText: {
        fontFamily: TRANSLATION_FONT_FAMILY,
        fontSize: 15,
        lineHeight: 23,
        color: theme.text,
        marginTop: SPACING.md,
        marginBottom: SPACING.sm,
    },
    toggle: {
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: 6,
        minHeight: 44,
        marginBottom: SPACING.xs,
    },
    toggleText: {
        fontSize: 14,
        fontWeight: '600',
        color: theme.iconPrimary,
    },

    // ----- Open issues on GitHub -----
    issues: {
        marginBottom: SPACING.xl,
    },
    issueRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        minHeight: 44,
        paddingHorizontal: SPACING.md,
        paddingVertical: SPACING.sm + 2,
    },
    issueRowDivider: {
        borderTopWidth: 1,
        borderTopColor: theme.border,
    },
    issueBody: {
        flex: 1,
    },
    issueKind: {
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
        color: theme.accent,
    },
    issueTitle: {
        fontSize: 15,
        lineHeight: 21,
        color: theme.text,
        marginTop: 2,
    },
    issuesEmpty: {
        fontSize: 14,
        color: theme.textSecondary,
        padding: SPACING.md,
    },
    issuesAll: {
        fontSize: 14,
        fontWeight: '600',
        color: theme.iconPrimary,
    },

    // ----- Closing: ask for the next step -----
    feedback: {
        ...common.groupCard,
        padding: SPACING.lg,
        alignItems: 'flex-start',
    },
    feedbackTitle: {
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: 20,
        lineHeight: 26,
        color: theme.text,
    },
    feedbackText: {
        fontSize: 15,
        lineHeight: 22,
        color: theme.textSecondary,
        marginTop: SPACING.xs,
        marginBottom: SPACING.md,
    },
    feedbackButton: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        minHeight: 44,
        paddingHorizontal: SPACING.md,
        borderRadius: RADIUS.md,
        backgroundColor: theme.featured,
    },
    feedbackButtonText: {
        fontSize: 15,
        fontWeight: '600',
        color: theme.featuredText,
    },
    feedbackButtons: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: SPACING.sm,
    },
    feedbackButtonSecondary: {
        backgroundColor: 'transparent',
        borderWidth: 1,
        borderColor: theme.border,
    },
    feedbackButtonSecondaryText: {
        color: theme.text,
    },
    feedbackHint: {
        fontSize: FONT_SIZES.small,
        lineHeight: 18,
        color: theme.textSecondary,
        marginTop: SPACING.sm,
    },
});
