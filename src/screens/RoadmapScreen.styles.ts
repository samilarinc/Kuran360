import { StyleSheet } from 'react-native';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';
import type { CommonStyles } from '@/contexts/ThemeContext';
import { TRANSLATION_FONT_FAMILY, TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';

export const CONTENT_MAX_WIDTH = 720;
/** The star of a group of plans */
export const GROUP_STAR = 20;
/** The bigger star of today and of a phase, with the phase's number in it */
export const PHASE_STAR = 30;
const RAIL = 2;
const ROW = 48;
// The thread runs through the stars' centres, level with the headings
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

    // ----- What comes next, and the topic shown -----
    listHead: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: SPACING.md,
        marginBottom: SPACING.md,
    },
    listTitle: {
        flex: 1,
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: 22,
        lineHeight: 28,
        color: theme.text,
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
        // Down through the next heading's star, also over today's margin
        bottom: -(ROW / 2 + SPACING.sm),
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
    // A heading with its items; the padding keeps the thread whole down to the next heading
    group: {
        paddingLeft: TEXT_LEFT,
        paddingBottom: SPACING.sm,
    },
    star: {
        position: 'absolute',
        left: 0,
        top: (ROW - PHASE_STAR) / 2,
        width: PHASE_STAR,
        height: PHASE_STAR,
        alignItems: 'center',
        justifyContent: 'center',
    },
    heading: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        minHeight: ROW,
    },
    headingText: {
        flexShrink: 1,
        flexGrow: 1,
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: 20,
        lineHeight: 26,
        color: theme.text,
    },
    item: {
        marginLeft: SPACING.md,
    },
    itemRow: {
        minHeight: 40,
        justifyContent: 'center',
        paddingVertical: 7,
    },
    itemTitle: {
        fontSize: 16,
        lineHeight: 22,
        color: theme.text,
    },
    itemTitleOpen: {
        fontWeight: '600',
    },
    // Set off from the titles around it by a gilded rule, like an open prayer time method
    itemBody: {
        gap: SPACING.xs,
        marginTop: SPACING.xs,
        marginBottom: SPACING.md,
        paddingLeft: SPACING.md,
        borderLeftWidth: 2,
        borderLeftColor: theme.accent,
    },
    detail: {
        fontSize: 14,
        lineHeight: 21,
        color: theme.textSecondary,
    },

    today: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.md,
        minHeight: ROW,
        paddingBottom: 0,
        marginBottom: SPACING.sm,
    },
    todayText: {
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
        color: theme.accent,
    },
    todayRule: {
        flex: 1,
        height: 1,
        backgroundColor: theme.accent,
        opacity: 0.4,
    },

    phaseNumber: {
        position: 'absolute',
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
        color: theme.accent,
    },
    phaseHeading: {
        flex: 1,
        paddingVertical: SPACING.xs,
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
        marginTop: SPACING.xs,
        paddingBottom: SPACING.sm,
    },
    stepMeta: {
        flexDirection: 'row',
        gap: SPACING.md,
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
