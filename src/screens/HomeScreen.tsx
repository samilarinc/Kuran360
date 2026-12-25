import React, { useState, useMemo } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SurahList } from '@/components/SurahList';
import { AppHeader } from '@/components/AppHeader';
import { DownloadRequired } from '@/components/DownloadRequired';
import { foldForSearch } from '@/utils/searchFold';
import { SearchInput } from '@/components/SearchInput';
import { quranData } from '@/data/quranData';
import { Surah } from '@/types';
import { useTheme } from '@/contexts/ThemeContext';
import { useDownloadData } from '@/hooks/useDownloadData';
import { useTranslation } from 'react-i18next';
import { getSurahName } from '@/utils/surahName';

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
  // Surah metadata is bundled with the app, so the list is there from the first frame
  const surahs = quranData.surahs;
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
      surah.number.toString() === query
    );
  }, [surahs, searchQuery, t]);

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
      <SearchInput
        style={[common.mhMd, common.mtMd]}
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder={t('homeScreen.searchPlaceholder')}
        onClear={() => setSearchQuery('')}
        autoCorrect={false}
        autoCapitalize="none"
      />
      <SurahList
        surahs={filteredSurahs}
        onSurahSelect={handleSurahSelect}
        scrollToSurah={lastSelectedSurah}
      />
    </SafeAreaView>
  );
};
