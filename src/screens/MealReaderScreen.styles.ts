import { StyleSheet } from 'react-native';
import { SPACING, FONT_SIZES, RADIUS, Theme } from '@/theme';
import { TRANSLATION_FONT_FAMILY } from '@/constants/fonts';

// The pager, bars and surah header come from QuranPageScreen.styles; these are the reading text's own
export const createStyles = (theme: Theme) => StyleSheet.create({
    // A book-like measure: long lines are hard to follow
    column: {
        width: '100%',
        maxWidth: 720,
    },
    surahName: {
        fontSize: FONT_SIZES.large,
        fontWeight: '600',
        color: theme.text,
    },
    text: {
        color: theme.text,
        fontFamily: TRANSLATION_FONT_FAMILY,
    },
    verseParagraph: {
        marginBottom: SPACING.md,
    },
    verseNumber: {
        color: theme.primary,
        fontWeight: '600',
    },
    inlineNumber: {
        color: theme.primary,
        fontWeight: '600',
    },
    // Page number (or surah) and the settings button between the pager's previous and next
    pagerCenter: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: SPACING.sm,
        marginHorizontal: SPACING.sm,
    },
    settingsButton: {
        width: 40,
        height: 40,
        borderRadius: RADIUS.md,
        borderWidth: 1,
        borderColor: theme.border,
        backgroundColor: theme.cardBackground,
        alignItems: 'center',
        justifyContent: 'center',
    },
    sheetBody: {
        paddingHorizontal: SPACING.lg,
        paddingTop: SPACING.sm,
        gap: SPACING.md,
    },
});
