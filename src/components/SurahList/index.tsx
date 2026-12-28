import React, { useRef, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FlatList } from '@/components/Scrollable';
import { SHADOW } from '@msarinc/ui';
import { useTranslation } from 'react-i18next';
import { Surah } from '@/types';
import { useTheme, Theme, useThemedStyles } from '@/contexts/ThemeContext';
import { revelationOrderOf } from '@/data/revelationOrder';
import { getSurahName } from '@/utils/surahName';
import { MenuListRow } from '../MenuListRow';
import { RubElHizb } from '../RubElHizb';
import { VerseRose } from '../VerseRose';
import { FONT_SIZES, SPACING, RADIUS } from '@/theme';

const NUMBER_SIZE = 50;

interface SurahListProps {
  surahs: Surah[];
  onSurahSelect: (surah: Surah) => void;
  scrollToSurah?: Surah;
  /** Numbers the rows by revelation; the mushaf number moves to the detail line */
  byRevelation?: boolean;
}

interface SurahItemProps {
  surah: Surah;
  onPress: (surah: Surah) => void;
  theme: Theme;
  byRevelation: boolean;
}

const SurahItem: React.FC<SurahItemProps> = ({ surah, onPress, theme, byRevelation }) => {
  const { t } = useTranslation();
  const { common } = useTheme();
  const styles = useThemedStyles(createStyles);
  const details = [t('surahInfo.verseCount', { count: surah.verseCount }), t(`surahInfo.${surah.revelationPlace}`)];
  if (byRevelation) details.unshift(t('surahInfo.mushafNumber', { number: surah.number }));
  return (
    <MenuListRow
      variant="list"
      containerStyle={styles.surahItem}
      // Two shapes, so the place in the revelation order isn't taken for the surah number
      icon={(
        <>
          {byRevelation
            ? <RubElHizb size={NUMBER_SIZE} color={theme.featured} fill={theme.featured} />
            : <VerseRose size={NUMBER_SIZE} fill={theme.featured} ring={theme.featuredIcon} />}
          <View style={styles.numberOverlay}>
            <Text style={styles.numberText}>{byRevelation ? revelationOrderOf(surah.number) : surah.number}</Text>
          </View>
        </>
      )}
      iconColor="transparent"
      iconStyle={styles.surahNumber}
      title={getSurahName(t, surah)}
      titleStyle={common.title}
      subtitle={surah.arabicName}
      caption={details.join(' • ')}
      chevronStyle={styles.arrowText}
      onPress={() => onPress(surah)}
    />
  );
};

export const SurahList: React.FC<SurahListProps> = ({ surahs, onSurahSelect, scrollToSurah, byRevelation = false }) => {
  const flatListRef = useRef<FlatList>(null);
  const { theme, common } = useTheme();

  // Scroll to the surah opened last once; filtering the list afterwards must not keep jumping back to it
  const scrolledTo = useRef<number | null>(null);
  useEffect(() => {
    if (!scrollToSurah || scrolledTo.current === scrollToSurah.number) return;
    const index = surahs.findIndex(surah => surah.number === scrollToSurah.number);
    if (index === -1) return;
    // Use a timeout to ensure the FlatList is fully rendered
    const timer = setTimeout(() => {
      scrolledTo.current = scrollToSurah.number;
      flatListRef.current?.scrollToIndex({
        index,
        animated: true,
        viewPosition: 0.5, // Center the item in the view
      });
    }, 100);
    return () => clearTimeout(timer);
  }, [scrollToSurah, surahs]);

  return (
    <FlatList
      ref={flatListRef}
      data={surahs}
      renderItem={({ item }) => (
        <SurahItem surah={item} onPress={onSurahSelect} theme={theme} byRevelation={byRevelation} />
      )}
      keyExtractor={(item) => item.number.toString()}
      contentContainerStyle={common.pMd}
      showsVerticalScrollIndicator={false}
      // A tap on a surah opens it even while the search keyboard is up
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      // Disable virtualization since we only have 114 surahs - this ensures
      // all items are always rendered and scrollToIndex works reliably
      removeClippedSubviews={false}
      windowSize={150} // Render more items at once
      maxToRenderPerBatch={150} // Render all items in one batch
      initialNumToRender={114} // Render all items initially
      // Remove getItemLayout to let FlatList calculate positions accurately
      // This is more reliable for scrollToIndex positioning
      onScrollToIndexFailed={(info) => {
        // This should rarely happen now, but keep as fallback
        const wait = new Promise<void>(resolve => setTimeout(resolve, 500));
        void wait.then(() => {
          flatListRef.current?.scrollToIndex({ index: info.index, animated: true });
        });
      }}
    />
  );
};

const createStyles = (theme: Theme) => StyleSheet.create({
  surahItem: {
    backgroundColor: theme.cardBackground,
    marginVertical: SPACING.xs,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.md,
    ...SHADOW.sm,
  },
  surahNumber: {
    width: NUMBER_SIZE,
    height: NUMBER_SIZE,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SPACING.md,
  },
  numberOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numberText: {
    color: theme.featuredIcon,
    fontSize: FONT_SIZES.medium,
    fontWeight: 'bold',
  },
  arrowText: {
    fontSize: FONT_SIZES.xlarge,
    fontWeight: 'normal',
    color: theme.textSecondary,
  },
});
