import { StyleSheet } from 'react-native';
import { FONT_SIZES, SPACING, Theme, RADIUS } from '@/theme';
import { MENU_MAX_WIDTH } from '@/components/MenuTileGrid/index.styles';
import type { CommonStyles } from '@/contexts/ThemeContext';

export const createStyles = (theme: Theme, _common: CommonStyles) => {

    return StyleSheet.create({
        // Phone-width column, centered on tablets and desktop browsers so the cards don't stretch edge to edge
        contentContainer: {
            width: '100%',
            maxWidth: MENU_MAX_WIDTH,
            alignSelf: 'center',
            paddingHorizontal: SPACING.lg,
            paddingTop: SPACING.lg,
            paddingBottom: SPACING.xl,
        },
        heroCard: {
            flexDirection: 'row',
            alignItems: 'center',
            borderRadius: RADIUS.lg,
            padding: SPACING.lg,
            marginBottom: SPACING.lg,
            backgroundColor: theme.featured,
            borderWidth: 1,
            borderColor: theme.featuredBorder,
        },
        heroResume: {
            alignSelf: 'flex-start',
            marginTop: 2,
        },
        // Label quiet, place prominent: the eye goes to the surah and verse first
        heroResumeLabel: {
            fontSize: FONT_SIZES.small,
            color: theme.featuredMuted,
        },
        heroResumePlace: {
            fontSize: FONT_SIZES.medium - 1,
            fontWeight: '600',
            color: theme.featuredText,
        },
        heroIconWrap: {
            width: 48,
            height: 48,
            borderRadius: RADIUS.md,
            backgroundColor: theme.featuredIconBackground,
            justifyContent: 'center',
            alignItems: 'center',
            marginRight: SPACING.md,
        },
        // Shortcuts: pinned or most-opened tools, four to a row as small icon tiles
        shortcutsHeader: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
        },
        shortcutsEdit: {
            fontSize: FONT_SIZES.small + 1,
            fontWeight: '600',
            color: theme.iconPrimary,
            paddingHorizontal: SPACING.xs,
            paddingVertical: SPACING.xs,
            marginBottom: SPACING.sm,
        },
        shortcutsGrid: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            marginHorizontal: -SPACING.xs,
        },
        shortcut: {
            width: '25%',
            alignItems: 'center',
            gap: SPACING.xs,
            paddingHorizontal: SPACING.xs,
            paddingBottom: SPACING.sm,
        },
        shortcutIcon: {
            width: 52,
            height: 52,
            borderRadius: RADIUS.md,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: theme.border,
        },
        shortcutTitle: {
            fontSize: FONT_SIZES.small,
            lineHeight: 16,
            textAlign: 'center',
            color: theme.text,
        },
        shortcutsAdd: {
            flexDirection: 'row',
            alignItems: 'center',
            alignSelf: 'flex-start',
            gap: SPACING.xs,
            marginBottom: SPACING.md,
            marginLeft: SPACING.xs,
        },
        // The Edit link's look without its margins, so it lines up with the + beside it
        shortcutsAddText: {
            fontSize: FONT_SIZES.small + 1,
            fontWeight: '600',
            color: theme.iconPrimary,
        },
        heroTitle: {
            fontSize: FONT_SIZES.large,
            fontWeight: '600',
            color: theme.featuredText,
        },
        appLinks: {
            flexDirection: 'row',
            gap: SPACING.sm,
            marginTop: SPACING.sm,
        },
        appLink: {
            flex: 1,
            alignItems: 'center',
            gap: SPACING.xs,
            paddingVertical: SPACING.sm + 4,
            borderRadius: RADIUS.md,
            backgroundColor: theme.cardBackground,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: theme.border,
        },
        appLinkText: {
            fontSize: FONT_SIZES.small + 2,
            fontWeight: '500',
            color: theme.text,
        },
        footer: {
            alignItems: 'center',
            paddingVertical: SPACING.xl,
            paddingHorizontal: SPACING.lg,
        },
    });
};
