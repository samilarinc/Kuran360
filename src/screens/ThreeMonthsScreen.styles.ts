import { StyleSheet } from 'react-native';
import { Theme, SPACING, RADIUS, FONT_SIZES } from '@/theme';
import type { CommonStyles } from '@/contexts/ThemeContext';
import { ARABIC_FONT_OPTIONS, TRANSLATION_FONT_FAMILY, TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';

const ARABIC_MONTH_FONT = ARABIC_FONT_OPTIONS.find(f => f.id === 'amiri')!.boldFamily;
const CELL = `${100 / 7}%` as const;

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
        offSeason: {
            ...common.text,
            color: theme.textSecondary,
            textAlign: 'center',
            marginTop: SPACING.xl,
        },
        // Ink-green hero carrying the season's path; the gold is the only color on it
        hero: {
            paddingHorizontal: SPACING.lg,
            paddingTop: SPACING.lg,
            paddingBottom: SPACING.md,
            marginBottom: SPACING.lg,
            borderRadius: RADIUS.lg,
            backgroundColor: theme.featured,
        },
        heroHead: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: SPACING.md,
        },
        heroTitle: {
            fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
            fontSize: 24,
            lineHeight: 31,
            color: theme.featuredText,
        },
        heroSpan: {
            marginTop: 2,
            fontSize: FONT_SIZES.small + 1,
            color: theme.featuredMuted,
        },
        heroArabic: {
            fontFamily: ARABIC_MONTH_FONT,
            fontSize: 30,
            lineHeight: 52,
            marginTop: -10,
            writingDirection: 'rtl',
            color: theme.featuredIcon,
        },
        path: {
            flexDirection: 'row',
            gap: 6,
            marginTop: SPACING.lg,
        },
        pathMonth: {
            gap: SPACING.sm,
        },
        pathLine: {
            height: 2,
            borderRadius: 1,
            backgroundColor: theme.featuredMuted + '55',
        },
        pathFill: {
            height: '100%',
            borderRadius: 1,
            backgroundColor: theme.featuredIcon,
        },
        // A kandil night on the path: a gold diamond, hollow until it has passed
        station: {
            position: 'absolute',
            top: -4,
            width: 10,
            height: 10,
            marginLeft: -5,
            borderWidth: 1.5,
            borderColor: theme.featuredIcon,
            transform: [{ rotate: '45deg' }],
        },
        stationAhead: {
            backgroundColor: theme.featured,
        },
        stationPast: {
            backgroundColor: theme.featuredIcon,
        },
        pathToday: {
            position: 'absolute',
            top: -5,
            width: 12,
            height: 12,
            marginLeft: -6,
            borderRadius: 6,
            borderWidth: 2,
            borderColor: theme.featured,
            backgroundColor: theme.featuredText,
        },
        pathLabel: {
            fontSize: FONT_SIZES.small,
            color: theme.featuredMuted,
        },
        pathLabelHere: {
            fontWeight: '700',
            color: theme.featuredText,
        },
        row: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.sm,
            minHeight: 56,
            paddingHorizontal: SPACING.md,
            paddingVertical: SPACING.sm,
        },
        rowDivider: {
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: theme.border,
        },
        // The path's station, repeated as the row's marker
        rowStation: {
            width: 10,
            height: 10,
            marginHorizontal: 3,
            borderWidth: 1.5,
            transform: [{ rotate: '45deg' }],
        },
        rowStationAhead: {
            borderColor: theme.accent,
        },
        rowStationTonight: {
            borderColor: theme.accent,
            backgroundColor: theme.accent,
        },
        rowStationPast: {
            borderColor: theme.border,
            backgroundColor: theme.border,
        },
        kandilName: {
            fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
            fontSize: FONT_SIZES.medium,
            color: theme.text,
        },
        rowBody: {
            flex: 1,
            gap: 2,
        },
        past: {
            color: theme.textSecondary,
        },
        meta: {
            fontSize: FONT_SIZES.small,
            color: theme.textSecondary,
        },
        when: {
            fontSize: FONT_SIZES.small,
            fontWeight: '600',
            color: theme.accent,
        },
        whenTonight: {
            color: theme.iconPrimary,
        },
        panel: {
            padding: SPACING.md,
            borderRadius: RADIUS.md,
            backgroundColor: theme.cardBackground,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: theme.border,
            gap: SPACING.sm,
        },
        // The month tabs sit directly on the calendar: one card, no gap between them
        monthTabs: {
            borderBottomLeftRadius: 0,
            borderBottomRightRadius: 0,
            borderBottomWidth: 0,
        },
        calendarPanel: {
            borderTopLeftRadius: 0,
            borderTopRightRadius: 0,
        },
        panelText: {
            fontSize: FONT_SIZES.small + 1,
            lineHeight: 20,
            color: theme.text,
            flexShrink: 1,
        },
        panelButton: {
            flexDirection: 'row',
            gap: SPACING.xs,
            alignSelf: 'center',
        },
        panelActions: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginTop: SPACING.xs,
        },
        quietLink: {
            fontSize: FONT_SIZES.small,
            color: theme.textSecondary,
        },
        // The daily pages the chosen deadline asks for, said as a number rather than a sentence
        pitch: {
            alignItems: 'center',
            paddingVertical: SPACING.sm,
        },
        pitchNumber: {
            fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
            fontSize: 28,
            lineHeight: 36,
            color: theme.text,
        },
        pitchDate: {
            fontSize: FONT_SIZES.small + 1,
            color: theme.textSecondary,
        },
        planTarget: {
            fontSize: FONT_SIZES.small,
            fontWeight: '600',
            color: theme.accent,
        },
        planHead: {
            flexDirection: 'row',
            alignItems: 'baseline',
            justifyContent: 'space-between',
        },
        planPage: {
            fontFamily: TRANSLATION_FONT_FAMILY,
            fontSize: 20,
            lineHeight: 28,
            fontVariant: ['tabular-nums'],
            color: theme.text,
        },
        planStatus: {
            fontSize: FONT_SIZES.small,
            fontWeight: '600',
            color: theme.iconPrimary,
        },
        planBehind: {
            color: theme.accent,
        },
        // Read so far, with a tick where the schedule says today should end
        bar: {
            height: 6,
            borderRadius: 4,
            backgroundColor: theme.border,
            overflow: 'visible',
        },
        barFill: {
            height: '100%',
            borderRadius: 4,
            backgroundColor: theme.featured,
        },
        barTarget: {
            position: 'absolute',
            top: -4,
            width: 2,
            height: 14,
            marginLeft: -1,
            borderRadius: 1,
            backgroundColor: theme.accent,
        },
        // A kandil's day in the fast calendar: the station, small, under the number
        dayStation: {
            position: 'absolute',
            bottom: 3,
            width: 5,
            height: 5,
            backgroundColor: theme.accent,
            transform: [{ rotate: '45deg' }],
        },
        week: {
            flexDirection: 'row',
        },
        weekday: {
            width: CELL,
            textAlign: 'center',
            fontSize: FONT_SIZES.small,
            color: theme.textSecondary,
        },
        grid: {
            flexDirection: 'row',
            flexWrap: 'wrap',
        },
        cell: {
            width: CELL,
            aspectRatio: 1,
            padding: 3,
        },
        day: {
            flex: 1,
            borderRadius: 999,
            alignItems: 'center',
            justifyContent: 'center',
        },
        dayToday: {
            borderWidth: 1.5,
            borderColor: theme.accent,
        },
        dayFasted: {
            backgroundColor: theme.featured,
        },
        dayMissed: {
            borderWidth: 1.5,
            borderColor: theme.error,
        },
        dayFuture: {
            opacity: 0.4,
        },
        dayText: {
            fontSize: FONT_SIZES.small + 1,
            fontVariant: ['tabular-nums'],
            color: theme.text,
        },
        dayTextFuture: {
            color: theme.textSecondary,
        },
        fastFoot: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginTop: SPACING.xs,
        },
        share: {
            padding: SPACING.xs,
        },
    });
