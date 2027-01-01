import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { FlatList } from '@/components/Scrollable';
import type { KeepPlace } from '@/hooks/useScreenState';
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
  keepPlace?: KeepPlace;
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

export const SurahList: React.FC<SurahListProps> = ({ surahs, onSurahSelect, keepPlace, byRevelation = false }) => {
  const { theme, common } = useTheme();
  const { select } = useStableMethods({ select: onSurahSelect });

  return (
    <FlatList
      keepPlace={keepPlace}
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
      initialNumToRender={Platform.OS === 'web' ? surahs.length : FIRST_ROWS}
      {...(Platform.OS === 'web' ? { windowSize: 150, maxToRenderPerBatch: 150 } : { windowSize: 9, maxToRenderPerBatch: 12 })}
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
