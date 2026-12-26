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
            paddingHorizontal: SPACING.md,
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
            paddingBottom: SPACING.lg,
            marginBottom: SPACING.sm,
            borderRadius: RADIUS.lg,
            backgroundColor: theme.featured,
        },
        heroArabic: {
            fontFamily: ARABIC_MONTH_FONT,
            fontSize: 32,
            lineHeight: 56,
            marginTop: -SPACING.sm,
            textAlign: 'center',
            writingDirection: 'rtl',
            color: theme.featuredIcon,
        },
        heroTitle: {
            fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
            fontSize: 24,
            lineHeight: 31,
            textAlign: 'center',
            color: theme.featuredText,
        },
        heroSpan: {
            marginTop: 2,
            fontSize: FONT_SIZES.small + 1,
            textAlign: 'center',
            color: theme.featuredMuted,
        },
        // Today's one task, under a gilded hairline
        heroToday: {
            alignItems: 'center',
            gap: SPACING.md,
            marginTop: SPACING.md,
            paddingTop: SPACING.md,
            borderTopWidth: 1,
            borderTopColor: theme.featuredIcon + '40',
        },
        heroTask: {
            fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
            fontSize: FONT_SIZES.large,
            lineHeight: 26,
            textAlign: 'center',
            color: theme.featuredText,
        },
        heroActions: {
            ...common.row,
            gap: SPACING.lg,
        },
        heroButton: {
            flexDirection: 'row',
            gap: SPACING.sm,
            backgroundColor: theme.featuredIcon,
        },
        heroButtonText: {
            fontWeight: '600',
            color: theme.featured,
        },
        heroWord: {
            fontSize: FONT_SIZES.medium,
            fontWeight: '600',
            color: theme.featuredText,
        },

        // Sections lie on the page itself, parted by gilded hairlines
        section: {
            borderBottomWidth: 1,
            borderBottomColor: theme.accent + '40',
            paddingBottom: SPACING.xs,
        },
        sectionHead: {
            ...common.row,
            gap: SPACING.sm,
            minHeight: 48,
            marginTop: SPACING.xs,
            paddingHorizontal: SPACING.xs,
        },
        sectionLast: {
            borderBottomWidth: 0,
        },
        sectionTitle: {
            fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
            fontSize: FONT_SIZES.large,
            lineHeight: 26,
            color: theme.text,
        },
        sectionValue: {
            flex: 1,
            textAlign: 'right',
        },
        sectionActions: {
            ...common.row,
            gap: SPACING.lg,
            paddingHorizontal: SPACING.xs,
        },
        sectionFoot: {
            ...common.rowBetween,
            flexWrap: 'wrap',
            columnGap: SPACING.md,
            minHeight: 44,
            paddingHorizontal: SPACING.xs,
        },
        wordAction: {
            ...common.row,
            gap: SPACING.sm,
            minHeight: 44,
        },
        wordActionText: {
            fontSize: FONT_SIZES.medium,
            fontWeight: '600',
            color: theme.iconPrimary,
        },
        wordActionQuiet: {
            fontWeight: '400',
            color: theme.textSecondary,
        },
        choices: {
            ...common.row,
            gap: SPACING.lg,
            paddingHorizontal: SPACING.xs,
            marginBottom: SPACING.sm,
        },
        choice: {
            minHeight: 44,
            justifyContent: 'center',
        },
        choiceText: {
            fontSize: FONT_SIZES.medium,
            color: theme.textSecondary,
        },
        choiceTextChosen: {
            fontWeight: '600',
            color: theme.text,
        },
        choiceRule: {
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 8,
            height: 2,
            borderRadius: 1,
            backgroundColor: theme.accent,
        },
        row: {
            paddingHorizontal: SPACING.xs,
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
            marginLeft: -5,
            borderColor: theme.featuredIcon,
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
        // The path's station, repeated as the row's marker
        rowStation: {
            marginHorizontal: 3,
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
        when: {
            fontSize: FONT_SIZES.small,
            fontWeight: '600',
            color: theme.accent,
        },
        whenTonight: {
            color: theme.iconPrimary,
        },
        // The daily pages the chosen deadline asks for, said as a number rather than a sentence
        pitch: {
            ...common.rowBetween,
            gap: SPACING.md,
            paddingHorizontal: SPACING.xs,
            paddingBottom: SPACING.md,
        },
        pitchNumber: {
            fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
            fontSize: 28,
            lineHeight: 36,
            color: theme.text,
        },
        planTarget: {
            fontSize: FONT_SIZES.small,
            fontWeight: '600',
            color: theme.accent,
        },
        planPage: {
            paddingHorizontal: SPACING.xs,
            fontFamily: TRANSLATION_FONT_FAMILY,
            fontSize: 20,
            lineHeight: 28,
            fontVariant: ['tabular-nums'],
            color: theme.text,
        },
        // Read so far, with a tick where the schedule says today should end
        bar: {
            height: 6,
            marginTop: SPACING.sm,
            marginHorizontal: SPACING.xs,
            marginBottom: SPACING.md,
            borderRadius: 4,
            backgroundColor: theme.border,
            overflow: 'visible',
        },
        barFill: {
            height: '100%',
            borderRadius: 4,
            backgroundColor: theme.iconPrimary,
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
            height: 48,
            alignItems: 'center',
            justifyContent: 'center',
        },
        day: {
            width: 42,
            height: 42,
            borderRadius: 21,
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
    });
