import { Platform, StyleSheet, ViewStyle } from 'react-native';
import { SPACING, FONT_SIZES, Theme, RADIUS } from '@/theme';
import { TRANSLATION_FONT_FAMILY } from '@/constants/fonts';

export const createStyles = (theme: Theme) => {
  return StyleSheet.create({
    swipeArea: {
      flex: 1,
    },
    // Web: the browser keeps vertical scrolling and pinch zoom, horizontal swipes are left to turn pages
    pageScroll: Platform.OS === 'web' ? ({ touchAction: 'pan-y pinch-zoom' } as unknown as ViewStyle) : {},
    content: {
      flexGrow: 1,
    },
    pageBlank: {
      flexGrow: 1,
      paddingVertical: SPACING.lg,
      paddingHorizontal: SPACING.md,
      paddingBottom: SPACING.xl,
      alignItems: 'center',
    },
    pageColumn: {
      width: '100%',
      maxWidth: 960,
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
    // The verse tapped, whose actions are open
    selectedVerse: {
      backgroundColor: theme.accent + '33',
      borderRadius: RADIUS.sm,
    },
    // The verse being recited
    playingVerse: {
      backgroundColor: theme.primary + '26',
      borderRadius: RADIUS.sm,
    },
  });
};
