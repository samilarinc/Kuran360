import { StyleSheet } from 'react-native';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';
import type { CommonStyles } from '@/contexts/ThemeContext';
import { TRANSLATION_FONT_FAMILY, TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';

export const CONTENT_MAX_WIDTH = 720;
const RAIL = 2;
const DOT = 11;
// The rail runs through the dots' centres; text starts past them
const RAIL_LEFT = DOT / 2 - RAIL / 2;
const TEXT_LEFT = DOT + SPACING.md;

export const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    content: {
        width: '100%',
        maxWidth: CONTENT_MAX_WIDTH,
        alignSelf: 'center',
        paddingHorizontal: SPACING.lg,
        paddingTop: SPACING.md,
        paddingBottom: SPACING.xl * 2,
    },
    // The one bold block: like the main menu's Surahs card
    hero: {
        backgroundColor: theme.featured,
        borderColor: theme.featuredBorder,
        borderWidth: 1,
        borderRadius: RADIUS.lg,
        padding: SPACING.lg,
        marginBottom: SPACING.xl,
    },
    heroTitle: {
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: 26,
        lineHeight: 32,
        color: theme.featuredText,
    },
    heroText: {
        fontFamily: TRANSLATION_FONT_FAMILY,
        fontSize: FONT_SIZES.medium,
        lineHeight: 24,
        color: theme.featuredMuted,
        marginTop: SPACING.sm,
    },
    heroRule: {
        height: 1,
        backgroundColor: theme.featuredIcon,
        opacity: 0.55,
        marginVertical: SPACING.md,
    },
    stats: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: SPACING.md,
    },
    stat: {
        flexGrow: 1,
        flexBasis: 90,
    },
    statValue: {
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: 24,
        lineHeight: 30,
        color: theme.featuredIcon,
    },
    statLabel: {
        fontSize: FONT_SIZES.small,
        color: theme.featuredMuted,
    },
    sectionLabel: {
        ...common.groupLabel,
    },
    sectionNote: {
        fontSize: 14,
        color: theme.textSecondary,
        marginTop: -SPACING.xs,
        marginBottom: SPACING.md,
        marginLeft: SPACING.xs,
    },
    // ----- Plans -----
    plansCard: {
        ...common.groupCard,
        marginBottom: SPACING.xl,
    },
    plan: {
        padding: SPACING.md,
    },
    planDivider: {
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: theme.border,
    },
    chip: {
        alignSelf: 'flex-start',
        borderWidth: 1,
        borderColor: theme.accent,
        borderRadius: RADIUS.pill,
        paddingHorizontal: SPACING.sm,
        paddingVertical: 2,
        marginBottom: SPACING.xs,
    },
    chipText: {
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
        color: theme.accent,
    },
    planTitle: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        color: theme.text,
    },
    planDetail: {
        fontSize: 14,
        lineHeight: 20,
        color: theme.textSecondary,
        marginTop: 2,
    },
    // ----- Phases -----
    phase: {
        marginBottom: SPACING.xl,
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
        lineHeight: 22,
        color: theme.text,
        marginTop: SPACING.sm,
        marginBottom: SPACING.md,
    },
    timeline: {
        position: 'relative',
    },
    rail: {
        position: 'absolute',
        left: RAIL_LEFT,
        top: DOT,
        bottom: DOT,
        width: RAIL,
        backgroundColor: theme.border,
    },
    item: {
        paddingLeft: TEXT_LEFT,
        paddingBottom: SPACING.md,
    },
    dot: {
        position: 'absolute',
        left: 0,
        top: 4,
        width: DOT,
        height: DOT,
        borderRadius: DOT / 2,
        borderWidth: 2,
        borderColor: theme.accent,
        backgroundColor: theme.background,
    },
    dotCurrent: {
        backgroundColor: theme.accent,
    },
    itemMeta: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'baseline',
        columnGap: SPACING.sm,
    },
    itemDate: {
        fontSize: FONT_SIZES.small,
        color: theme.textSecondary,
    },
    itemCommit: {
        fontSize: FONT_SIZES.small,
        color: theme.iconPrimary,
        fontFamily: 'monospace',
        textDecorationLine: 'underline',
    },
    itemTitle: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        color: theme.text,
        marginTop: 1,
    },
    itemDetail: {
        fontSize: 14,
        lineHeight: 20,
        color: theme.textSecondary,
        marginTop: 2,
    },
});
