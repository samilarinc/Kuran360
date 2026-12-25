import React from 'react';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/AppHeader';
import { DownloadRequired } from '@/components/DownloadRequired';
import { useTheme } from '@/contexts/ThemeContext';
import { useDownloadData } from '@/hooks/useDownloadData';

/** A reading screen opened (from the menu or a link) before the Quran data is downloaded */
export const QuranDataRequired: React.FC<{ navigation: any }> = ({ navigation }) => {
    const { common } = useTheme();
    const { t } = useTranslation();
    const download = useDownloadData({ isDataAvailable: false });

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('homeScreen.arabicTitle')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />
            <DownloadRequired
                title={t('homeScreen.downloadTitle')}
                description={t('homeScreen.downloadDescription')}
                totalBytes={download.totalBytes}
                downloading={download.downloading}
                downloadProgress={download.downloadProgress}
                downloadStatus={download.downloadStatus}
                downloadedBytes={download.downloadedBytes}
                onDownloadPress={download.handleDownloadData}
            />
        </SafeAreaView>
    );
};
