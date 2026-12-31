import React, { useRef, useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { FlatList } from '@/components/Scrollable';
import { SHADOW } from '@msarinc/ui';
import { useTranslation } from 'react-i18next';
import { Surah } from '@/types';
import { useTheme, Theme, useThemedStyles } from '@/contexts/ThemeContext';
import { revelationOrderOf } from '@/data/revelationOrder';
import { useStableMethods } from '@/hooks/useStableMethods';
import { getSurahName } from '@/utils/surahName';
import { MenuListRow } from '../MenuListRow';
import { RubElHizb } from '../RubElHizb';
import { VerseRose } from '../VerseRose';
import { FONT_SIZES, SPACING, RADIUS } from '@/theme';

const NUMBER_SIZE = 50;
const FIRST_ROWS = 12;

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

const SurahItem: React.FC<SurahItemProps> = React.memo(({ surah, onPress, theme, byRevelation }) => {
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
});
SurahItem.displayName = 'SurahItem';

export const SurahList: React.FC<SurahListProps> = ({ surahs, onSurahSelect, scrollToSurah, byRevelation = false }) => {
  const flatListRef = useRef<FlatList>(null);
  const { theme, common } = useTheme();
  const { select } = useStableMethods({ select: onSurahSelect });
  // Phones draw the rows as they come into view, down to the surah opened last so the list can go to it at once
  const [firstRows] = useState(() => Platform.OS === 'web'
    ? surahs.length
    : Math.max(FIRST_ROWS, surahs.findIndex(surah => surah.number === scrollToSurah?.number) + FIRST_ROWS));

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
        <SurahItem surah={item} onPress={select} theme={theme} byRevelation={byRevelation} />
      )}
      keyExtractor={(item) => item.number.toString()}
      contentContainerStyle={common.pMd}
      showsVerticalScrollIndicator={false}
      // A tap on a surah opens it even while the search keyboard is up
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      removeClippedSubviews={false}
      initialNumToRender={firstRows}
      {...(Platform.OS === 'web' ? { windowSize: 150, maxToRenderPerBatch: 150 } : { windowSize: 9, maxToRenderPerBatch: 12 })}
      // A row not drawn yet: go near it by the average height, then to the row itself
      onScrollToIndexFailed={(info) => {
        flatListRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false });
        setTimeout(() => {
          if (info.index < surahs.length) flatListRef.current?.scrollToIndex({ index: info.index, animated: false, viewPosition: 0.5 });
        }, 300);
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
