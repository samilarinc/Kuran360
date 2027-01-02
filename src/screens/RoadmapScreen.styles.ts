import { StyleSheet } from 'react-native';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';
import type { CommonStyles } from '@/contexts/ThemeContext';
import { TRANSLATION_FONT_FAMILY, TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';

export const CONTENT_MAX_WIDTH = 720;
/** The star that marks a plan or a step on the thread */
export const STAR = 14;
/** The bigger star of today and of a phase, with the phase's number in it */
export const PHASE_STAR = 30;
const RAIL = 2;
const ROW = 44;
// The thread runs through the stars' centres; a row's star sits at the height of its first line
const CENTRE = PHASE_STAR / 2;
const TEXT_LEFT = PHASE_STAR + SPACING.md;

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
        columnGap: SPACING.lg,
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
        minHeight: 44,
    },
    filterText: {
        fontSize: FONT_SIZES.medium,
        color: theme.textSecondary,
    },
    filterTextActive: {
        fontWeight: '600',
        color: theme.text,
    },
    filterRule: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 7,
        height: 2,
        borderRadius: 1,
        backgroundColor: theme.accent,
    },

    sectionLabel: {
        ...common.groupLabel,
    },

    // ----- The thread: plans ahead of today, then today and the phases behind it -----
    thread: {
        position: 'relative',
    },
    // From a row's star down to the next one's
    rail: {
        position: 'absolute',
        left: CENTRE - RAIL / 2,
        width: RAIL,
        top: ROW / 2,
        bottom: -ROW / 2,
        backgroundColor: theme.accent,
        opacity: 0.4,
    },
    railAhead: {
        position: 'absolute',
        left: CENTRE - RAIL / 2,
        width: RAIL,
        top: 0,
        bottom: -ROW / 2,
        opacity: 0.6,
    },
    item: {
        paddingLeft: TEXT_LEFT,
    },
    star: {
        position: 'absolute',
        left: CENTRE - STAR / 2,
        top: (ROW - STAR) / 2,
    },
    phaseStar: {
        position: 'absolute',
        left: 0,
        top: (ROW - PHASE_STAR) / 2,
        width: PHASE_STAR,
        height: PHASE_STAR,
        alignItems: 'center',
        justifyContent: 'center',
    },
    row: {
        flexDirection: 'row',
        gap: SPACING.sm,
        minHeight: ROW,
        paddingVertical: 10,
    },
    chevron: {
        marginTop: 4,
    },
    detail: {
        fontSize: 15,
        lineHeight: 22,
        color: theme.textSecondary,
        marginTop: -4,
        paddingBottom: SPACING.md,
    },

    planGroup: {
        paddingBottom: SPACING.md,
    },
    planStatus: {
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
        color: theme.accent,
        paddingLeft: TEXT_LEFT,
    },
    planTitle: {
        flex: 1,
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: 17,
        lineHeight: 24,
        color: theme.text,
    },
    todayText: {
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: 18,
        lineHeight: 24,
        color: theme.accent,
    },

    phaseNumber: {
        position: 'absolute',
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
        color: theme.accent,
    },
    phaseHeading: {
        flex: 1,
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'baseline',
        columnGap: SPACING.sm,
    },
    phaseName: {
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: 18,
        lineHeight: 24,
        color: theme.text,
    },
    phaseDates: {
        fontSize: FONT_SIZES.small,
        color: theme.textSecondary,
    },
    phaseText: {
        fontFamily: TRANSLATION_FONT_FAMILY,
        fontSize: 15,
        lineHeight: 23,
        color: theme.textSecondary,
        marginTop: -2,
        paddingBottom: SPACING.sm,
    },
    stepTitle: {
        flex: 1,
        fontSize: FONT_SIZES.medium,
        lineHeight: 24,
        color: theme.text,
    },
    stepMeta: {
        flexDirection: 'row',
        gap: SPACING.md,
        marginTop: -SPACING.sm,
        paddingBottom: SPACING.md,
    },
    stepDate: {
        fontSize: FONT_SIZES.small,
        color: theme.textSecondary,
    },
    stepCommit: {
        fontSize: FONT_SIZES.small,
        color: theme.iconPrimary,
    },

    // ----- Open issues on GitHub -----
    issues: {
        marginTop: SPACING.xl,
    },
    issueRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm + 2,
        minHeight: 44,
        paddingHorizontal: SPACING.xs,
    },
    issueTitle: {
        flex: 1,
        fontSize: 15,
        lineHeight: 21,
        color: theme.text,
    },
    issuesAll: {
        fontSize: 15,
        fontWeight: '600',
        color: theme.iconPrimary,
    },

    // ----- Closing: ask for the next step -----
    feedback: {
        ...common.groupCard,
        padding: SPACING.lg,
        marginTop: SPACING.xl,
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
});
