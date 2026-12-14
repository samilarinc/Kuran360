import { StyleSheet } from 'react-native';
import { Theme } from '@/contexts/ThemeContext';
import { SPACING, FONT_SIZES, RADIUS } from '@/theme';
import { TRANSLATION_FONT_FAMILY, TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';
import type { CommonStyles } from '@/contexts/ThemeContext';

export const createStyles = (theme: Theme, common: CommonStyles) => {
    return StyleSheet.create({
        avatar: { width: 64, height: 64, borderRadius: 32 },
        appleButton: { height: 48, width: '100%' },
        // Signed out: a gilded icon, what signing in gives, and the sign-in buttons in a centered column
        signInCard: {
            alignItems: 'center',
            paddingVertical: SPACING.xl,
            paddingHorizontal: SPACING.lg,
        },
        signInIcon: {
            width: 56,
            height: 56,
            borderRadius: 28,
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: SPACING.md,
            backgroundColor: theme.featured,
            borderWidth: 1,
            borderColor: theme.featuredIcon + '66',
        },
        signInTitle: {
            fontSize: FONT_SIZES.large,
            fontWeight: '700',
            color: theme.text,
            textAlign: 'center',
        },
        signInText: {
            ...common.smallText,
            maxWidth: 340,
            marginTop: SPACING.xs,
            lineHeight: FONT_SIZES.small * 1.5,
            textAlign: 'center',
        },
        signInButtons: {
            width: '100%',
            maxWidth: 340,
            marginTop: SPACING.lg,
            gap: SPACING.sm,
        },
        // Google's own neutral style: white or dark surface, the four-color G, plain text
        googleButton: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: SPACING.sm,
            height: 48,
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: theme.border,
            backgroundColor: theme.surface,
        },
        googleButtonText: {
            fontSize: FONT_SIZES.medium,
            fontWeight: '600',
            color: theme.text,
        },
        // Signed in: one readable column, also on wide web windows
        page: {
            width: '100%',
            maxWidth: 720,
            alignSelf: 'center',
        },
        // The reader's plate: the binding green of the main menu's featured block, with a gilded initial
        plate: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.md,
            padding: SPACING.lg,
            marginBottom: SPACING.xl,
            borderRadius: RADIUS.lg,
            borderWidth: 1,
            backgroundColor: theme.featured,
            borderColor: theme.featuredBorder,
        },
        initialMark: {
            width: 64,
            height: 64,
            borderRadius: 32,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 1.5,
            borderColor: theme.featuredIcon,
            backgroundColor: theme.featuredIconBackground,
        },
        initial: {
            fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
            fontSize: FONT_SIZES.xxlarge - 4,
            color: theme.featuredIcon,
        },
        name: {
            fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
            fontSize: FONT_SIZES.xlarge,
            lineHeight: FONT_SIZES.xlarge * 1.25,
            color: theme.featuredText,
        },
        email: {
            fontSize: FONT_SIZES.small + 2,
            color: theme.featuredMuted,
            marginTop: 2,
        },
        editNameButton: {
            width: 40,
            height: 40,
            borderRadius: 20,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 1,
            borderColor: theme.featuredIcon + '55',
        },
        nameInput: {
            fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
            fontSize: FONT_SIZES.large,
            color: theme.featuredText,
            borderBottomWidth: 1.5,
            borderBottomColor: theme.featuredIcon,
            paddingVertical: SPACING.xs,
            marginBottom: SPACING.md,
        },
        plateButton: {
            flex: 1,
            minHeight: 40,
            borderRadius: RADIUS.md,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 1,
            borderColor: theme.featuredMuted + '66',
        },
        plateButtonGold: {
            backgroundColor: theme.featuredIcon,
            borderColor: theme.featuredIcon,
        },
        plateButtonText: {
            fontSize: FONT_SIZES.small + 2,
            fontWeight: '600',
            color: theme.featuredText,
        },
        plateButtonGoldText: {
            color: theme.featured,
        },
        readRow: {
            minHeight: 64,
        },
        readTitleLine: {
            flexDirection: 'row',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            gap: SPACING.sm,
        },
        readTitle: {
            ...common.text,
            fontWeight: '600',
            flex: 1,
        },
        // The verse in the translation face, as it reads in the surah
        readText: {
            fontFamily: TRANSLATION_FONT_FAMILY,
            fontSize: FONT_SIZES.small + 2,
            color: theme.textSecondary,
            marginTop: 2,
        },
        linkValue: {
            ...common.smallText,
            fontWeight: '600',
        },
        emptyText: {
            ...common.emptyStateText,
            paddingVertical: SPACING.lg,
            marginBottom: SPACING.lg,
        },
    });
};
