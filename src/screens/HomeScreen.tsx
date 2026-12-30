import React, { useState, useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SurahList } from '@/components/SurahList';
import { AppHeader } from '@/components/AppHeader';
import { DownloadRequired } from '@/components/DownloadRequired';
import { foldForSearch } from '@/utils/searchFold';
import { SearchInput } from '@/components/SearchInput';
import { quranData } from '@/data/quranData';
import { SURAHS_BY_REVELATION, revelationOrderOf } from '@/data/revelationOrder';
import { AppSettings, Surah } from '@/types';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme } from '@/contexts/ThemeContext';
import { SPACING } from '@/theme';
import { useDownloadData } from '@/hooks/useDownloadData';
import { useTranslation } from 'react-i18next';
import { getSurahName } from '@/utils/surahName';
import { guideTarget } from '@/services/guide';

const ORDERS: { id: NonNullable<AppSettings['surahListOrder']>; labelKey: string }[] = [
  { id: 'mushaf', labelKey: 'homeScreen.orderMushaf' },
  { id: 'revelation', labelKey: 'homeScreen.orderRevelation' },
];

interface HomeScreenProps {
  navigation: any;
  onSurahSelect?: (surah: Surah) => void;
  lastSelectedSurah?: Surah;
  isDataAvailable: boolean;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  navigation,
  onSurahSelect,
  lastSelectedSurah,
  isDataAvailable
}) => {
  const { common } = useTheme();
  const { t } = useTranslation();
  const { settings, updateSettings } = useSettings();
  const order = settings.surahListOrder ?? 'mushaf';
  const byRevelation = order === 'revelation';
  // Surah metadata is bundled with the app, so the list is there from the first frame
  const surahs = useMemo(
    () => byRevelation ? SURAHS_BY_REVELATION.map(number => quranData.surahs[number - 1]) : quranData.surahs,
    [byRevelation]
  );
  const {
    downloading,
    downloadProgress,
    downloadStatus,
    downloadedBytes,
    totalBytes: totalBytesFromDownload,
    handleDownloadData,
  } = useDownloadData({ isDataAvailable });
  const [searchQuery, setSearchQuery] = useState('');

  // Filter surahs based on search query
  const filteredSurahs = useMemo(() => {
    if (!searchQuery.trim()) {
      return surahs;
    }
    const query = foldForSearch(searchQuery);
    return surahs.filter(surah =>
      foldForSearch(getSurahName(t, surah)).includes(query) ||
      foldForSearch(surah.arabicName).includes(query) ||
      foldForSearch(surah.name).includes(query) ||
      surah.number.toString() === query ||
      (byRevelation && revelationOrderOf(surah.number).toString() === query)
    );
  }, [surahs, searchQuery, t, byRevelation]);

  const handleSurahSelect = (surah: Surah) => {
    if (onSurahSelect) {
      onSurahSelect(surah);
    } else {
      navigation.navigate('SurahDetail', { surah });
    }
  };

  // Show download screen if data is not available
  if (!isDataAvailable) {
    return (
      <SafeAreaView edges={['left', 'right']} style={common.container}>
        <AppHeader
          title={t('homeScreen.arabicTitle')}
          showBackButton={true}
          onBackPress={() => navigation.goBack()}
          showHomeButton={true}
          onHomePress={() => navigation.navigate('Main')}
        />
        <DownloadRequired
          title={t('homeScreen.downloadTitle')}
          description={t('homeScreen.downloadDescription')}
          totalBytes={totalBytesFromDownload}
          downloading={downloading}
          downloadProgress={downloadProgress}
          downloadStatus={downloadStatus}
          downloadedBytes={downloadedBytes}
          onDownloadPress={handleDownloadData}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['left', 'right']} style={common.container}>
      <AppHeader
        title={t('homeScreen.arabicTitle')}
        showBackButton={true}
        onBackPress={() => navigation.goBack()}
        showHomeButton={true}
        onHomePress={() => navigation.navigate('Main')}
      />
      <View ref={guideTarget('home-search')} collapsable={false}>
        <SearchInput
          style={[common.mhMd, common.mtMd]}
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={t('homeScreen.searchPlaceholder')}
          onClear={() => setSearchQuery('')}
          autoCorrect={false}
          autoCapitalize="none"
        />
      </View>
      <View ref={guideTarget('home-order')} collapsable={false} style={[common.segmented, styles.order]} accessibilityRole="radiogroup">
        {ORDERS.map(({ id, labelKey }) => {
          const active = order === id;
          return (
            <TouchableOpacity
              key={id}
              style={[common.segment, active && common.segmentActive]}
              onPress={() => updateSettings({ surahListOrder: id })}
              activeOpacity={0.8}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
            >
              <Text style={[common.segmentText, active && common.segmentTextActive]} numberOfLines={1}>
                {t(labelKey)}
              </Text>
              {active && <View style={common.segmentGilding} />}
            </TouchableOpacity>
          );
        })}
      </View>
      <SurahList
        // A new list per order: it opens at the top, or at the surah read last
        key={order}
        byRevelation={byRevelation}
        surahs={filteredSurahs}
        onSurahSelect={handleSurahSelect}
        scrollToSurah={lastSelectedSurah}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  order: {
    marginHorizontal: SPACING.md,
    marginTop: SPACING.sm,
  },
});
