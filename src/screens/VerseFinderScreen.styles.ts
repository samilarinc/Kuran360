import { StyleSheet } from 'react-native';
import { SPACING, FONT_SIZES, RADIUS, Theme } from '@/theme';
import type { CommonStyles } from '@/contexts/ThemeContext';

export const FILE_BUTTON_HEIGHT = 44;

export const createStyles = (theme: Theme, common: CommonStyles) => {
    const featuredPanel = {
        borderRadius: RADIUS.lg,
        borderWidth: 1,
        borderColor: theme.featuredBorder,
        backgroundColor: theme.featured,
    } as const;

    return StyleSheet.create({
        content: {
            flexGrow: 1,
            padding: SPACING.md,
            gap: SPACING.md,
        },
        warningCard: {
            ...common.row,
            gap: SPACING.sm,
            borderColor: theme.warning,
            backgroundColor: theme.warning + '14',
        },
        buttonRow: {
            ...common.rowWrap,
            gap: SPACING.sm,
        },
        // The illuminated panel the medallion sits on; the listening rings are clipped at its edges
        panel: {
            ...featuredPanel,
            alignItems: 'center',
            justifyContent: 'center',
            gap: SPACING.lg,
            paddingHorizontal: SPACING.md,
            paddingTop: SPACING.xl,
            paddingBottom: SPACING.md,
            overflow: 'hidden',
        },
        // Fills the page before a result; not flex: 1, whose zero basis would squeeze it under the open details card
        panelTall: {
            flexGrow: 1,
            flexShrink: 0,
        },
        // Opens the technical details (engine status, model choice)
        infoButton: {
            position: 'absolute',
            top: 0,
            right: 0,
            width: 44,
            height: 44,
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1,
        },
        micHint: {
            fontSize: FONT_SIZES.medium,
            lineHeight: 24,
            maxWidth: 320,
            textAlign: 'center',
            color: theme.featuredText,
        },
        panelNote: {
            fontSize: FONT_SIZES.small,
            color: theme.featuredMuted,
        },
        fileButton: {
            ...common.row,
            gap: SPACING.sm,
            minHeight: FILE_BUTTON_HEIGHT,
            paddingHorizontal: SPACING.md,
        },
        fileButtonText: {
            fontSize: FONT_SIZES.small,
            fontWeight: '600',
            color: theme.featuredIcon,
        },
        heardLabel: {
            fontSize: FONT_SIZES.small,
            textAlign: 'center',
            color: theme.featuredMuted,
        },
        transcript: {
            ...common.arabicText,
            fontSize: FONT_SIZES.large,
            lineHeight: FONT_SIZES.large * 1.8,
            textAlign: 'center',
            color: theme.featuredText,
        },
        // The likeliest verse: the words that were heard are gilded
        bestResult: {
            ...featuredPanel,
            borderColor: theme.featuredIcon,
            padding: SPACING.lg,
        },
        bestTitle: {
            flex: 1,
            fontSize: FONT_SIZES.large,
            fontWeight: '700',
            color: theme.featuredText,
        },
        bestArabic: {
            ...common.arabicText,
            lineHeight: FONT_SIZES.arabic * 1.9,
            marginTop: SPACING.sm,
            color: theme.featuredMuted,
        },
        bestMatchedWord: {
            color: theme.featuredIcon,
        },
        matchedWord: {
            backgroundColor: theme.primary + '30',
            color: theme.text,
        },
        unmatchedWord: {
            color: theme.textSecondary,
        },
        resultArabic: {
            ...common.arabicText,
            fontSize: FONT_SIZES.large,
            lineHeight: FONT_SIZES.large * 1.8,
            marginTop: SPACING.sm,
        },
    });
};
