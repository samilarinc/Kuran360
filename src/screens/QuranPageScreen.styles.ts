import { StyleSheet } from 'react-native';
import { SPACING, FONT_SIZES, Theme, RADIUS } from '@/theme';
import { TRANSLATION_FONT_FAMILY } from '@/constants/fonts';

export const createStyles = (theme: Theme) => {
  return StyleSheet.create({
    content: {
      paddingVertical: SPACING.lg,
      paddingHorizontal: SPACING.md,
      paddingBottom: SPACING.xl,
      alignItems: 'center',
    },
    pageColumn: {
      width: '100%',
      maxWidth: 960,
    },
    surahHeader: {
      alignItems: 'center',
      marginTop: SPACING.lg,
      marginBottom: SPACING.md,
      paddingVertical: SPACING.sm,
      borderBottomWidth: 1,
      borderBottomColor: theme.border,
    },
    surahHeaderArabic: {
      fontSize: FONT_SIZES.xlarge,
      color: theme.text,
    },
    surahHeaderName: {
      fontSize: FONT_SIZES.small,
      color: theme.textSecondary,
      marginTop: SPACING.xs,
    },
    pageArabicText: {
      color: theme.text,
      textAlign: 'justify',
      writingDirection: 'rtl',
    },
    verseNumberMark: {
      fontSize: FONT_SIZES.medium,
      color: theme.primary,
      fontWeight: '600',
    },
    versesRow: {
      flexDirection: 'row-reverse',
      flexWrap: 'wrap',
      alignItems: 'flex-start',
      justifyContent: 'flex-end',
    },
    verseColumn: {
      // No explicit alignItems override: flex column defaults to 'stretch', so the
      // Arabic line and its translation both stretch to whichever of them is wider -
      // that's what keeps the two visually spanning about the same width.
      maxWidth: '100%',
      paddingHorizontal: SPACING.sm,
      paddingBottom: SPACING.lg,
    },
    verseColumnArabicText: {
      color: theme.text,
      textAlign: 'center',
      writingDirection: 'rtl',
    },
    verseColumnTranslationText: {
      marginTop: SPACING.xs,
      color: theme.text,
      textAlign: 'center',
      writingDirection: 'ltr',
      fontFamily: TRANSLATION_FONT_FAMILY,
      lineHeight: 1.5 * FONT_SIZES.medium,
    },
    wordByWordGrid: {
      flexDirection: 'row-reverse',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: SPACING.xs,
      marginTop: SPACING.xs,
    },
    translationFont: {
      fontFamily: TRANSLATION_FONT_FAMILY,
    },
    mealBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      paddingHorizontal: SPACING.md,
      paddingBottom: SPACING.md,
      backgroundColor: theme.surface,
    },
    juzPicker: {
      width: 132,
    },
    mealButton: {
      paddingVertical: SPACING.sm,
      borderRadius: RADIUS.md,
      backgroundColor: theme.cardBackground,
      borderWidth: 1,
      borderColor: theme.border,
      alignItems: 'center',
    },
    // Fits a 360-wide phone: previous, the page field with its button, next
    pagerBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.md,
      borderTopWidth: 1,
      borderTopColor: theme.border,
      backgroundColor: theme.surface,
    },
    pagerButton: {
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.sm,
      borderRadius: RADIUS.md,
      backgroundColor: theme.cardBackground,
      borderWidth: 1,
      borderColor: theme.border,
      minWidth: 80,
      alignItems: 'center',
    },
    // The verse being recited
    playingVerse: {
      backgroundColor: theme.primary + '26',
      borderRadius: RADIUS.sm,
    },
    playButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: theme.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pageInput: {
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: RADIUS.md,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.sm,
      color: theme.text,
      backgroundColor: theme.cardBackground,
      minWidth: 72,
      textAlign: 'center',
      fontSize: FONT_SIZES.medium,
    },
  });
};
