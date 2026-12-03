import { StyleSheet } from 'react-native';
import { Theme, SPACING, RADIUS, FONT_SIZES } from '@/theme';
import type { CommonStyles } from '@/contexts/ThemeContext';

export const createStyles = (theme: Theme, common: CommonStyles) => {
    const separator = {
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: theme.border + '30',
    };

    return StyleSheet.create({
        content: {
            paddingHorizontal: SPACING.lg,
            paddingTop: SPACING.md,
            paddingBottom: SPACING.xl,
        },
        group: {
            ...common.groupCard,
            marginBottom: SPACING.lg,
        },
        appOnly: {
            padding: SPACING.md,
        },
        // One card for every missing permission, in the warning color
        notice: {
            borderColor: theme.warning,
        },
        noticeItem: {
            padding: SPACING.md,
            ...separator,
        },
        noticeTitle: {
            ...common.textStrong,
            flex: 1,
        },
        noticeMessage: {
            ...common.smallText,
            marginTop: SPACING.xs,
            marginBottom: SPACING.sm,
        },
        // The location at the top: where the times and alerts come from
        locationRow: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: SPACING.md,
            paddingVertical: SPACING.sm + SPACING.xs,
            ...separator,
        },
        locationName: {
            ...common.textStrong,
        },
        iconWrap: {
            width: 30,
            height: 30,
            borderRadius: RADIUS.sm,
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: SPACING.md,
            backgroundColor: theme.iconPrimary + '1A',
        },
        // A prayer's row: its icon, name and what is set, the time lined up on the right like a timetable
        prayerRow: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: SPACING.md,
            paddingVertical: SPACING.sm + SPACING.xs,
            ...separator,
        },
        prayerRowOpen: {
            backgroundColor: theme.primary + '08',
        },
        prayerIcon: {
            width: 36,
            height: 36,
            borderRadius: 18,
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: SPACING.md,
        },
        prayerSummary: {
            ...common.smallText,
            color: theme.secondary,
            marginTop: 2,
        },
        prayerSummaryOn: {
            color: theme.primary,
        },
        prayerTime: {
            ...common.textStrong,
            fontSize: FONT_SIZES.large,
            fontVariant: ['tabular-nums'],
            marginLeft: SPACING.sm,
            marginRight: SPACING.xs,
        },
        prayerTimeOff: {
            color: theme.secondary,
            fontWeight: '400',
        },
        // The open prayer's settings, set off from the rows by a tint and a gilded rule on the left
        prayerDetails: {
            backgroundColor: theme.primary + '08',
            borderLeftWidth: 2,
            borderLeftColor: theme.accent,
            ...separator,
        },
        // Minutes and other choices under a switch row
        choice: {
            paddingHorizontal: SPACING.md,
            paddingVertical: SPACING.sm + SPACING.xs,
            ...separator,
        },
        choiceLabel: {
            ...common.smallText,
            marginBottom: SPACING.sm,
        },
        choiceNote: {
            ...common.smallText,
            color: theme.secondary,
            marginTop: SPACING.sm,
        },
        // A setting whose value is picked from a list: name on the left, the choice and a chevron on the right
        valueRow: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: SPACING.md,
            paddingVertical: SPACING.sm + SPACING.xs,
            ...separator,
        },
        valueText: {
            ...common.text,
            color: theme.secondary,
            marginRight: SPACING.xs,
            flexShrink: 1,
        },
        soundRow: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: SPACING.md,
            paddingVertical: SPACING.sm,
            ...separator,
        },
        addRow: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: SPACING.md,
            paddingVertical: SPACING.sm + SPACING.xs,
        },
        footnote: {
            ...common.footerText,
            marginTop: -SPACING.sm,
            marginBottom: SPACING.lg,
            marginHorizontal: SPACING.xs,
        },
        pills: {
            ...common.rowWrap,
            gap: 6,
        },
        pill: {
            minWidth: 40,
            alignItems: 'center',
            paddingHorizontal: SPACING.sm,
            paddingVertical: 5,
            borderRadius: RADIUS.xl,
            borderWidth: 1,
            borderColor: theme.border,
            backgroundColor: theme.cardBackground,
        },
        pillText: {
            fontSize: FONT_SIZES.small,
            fontWeight: '500',
            color: theme.text,
        },
    });
};
