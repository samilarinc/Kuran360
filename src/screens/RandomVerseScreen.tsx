import React, { useState, useEffect, useRef } from 'react';
import { View, TouchableOpacity, Dimensions, Animated } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Shuffle } from 'lucide-react-native';
import { Verse } from '@/components/Verse';
import { AppHeader } from '@/components/AppHeader';
import { DownloadRequired } from '@/components/DownloadRequired';
import { AppButton } from '@/components/AppButton';
import { LoadingView } from '@/components/LoadingView';
import { ErrorView } from '@/components/ErrorView';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { getSurahName } from '@/utils/surahName';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { useDownloadData } from '@/hooks/useDownloadData';
import { getRandomVerse, loadSurah } from '@/data/quranData';
import { Surah, Verse as VerseType } from '@/types';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createStyles } from './RandomVerseScreen.styles';
import { guideTarget } from '@/services/guide';

interface RandomVerseScreenProps {
    navigation: {
        navigate: (screen: 'Main' | 'Home' | 'SurahDetail' | 'Settings' | 'Search' | 'About' | 'Profile' | 'Forum' | 'ForumThread' | 'RandomVerse', params?: any) => void;
        goBack: () => void;
    };
    isDataAvailable: boolean;
}

// Only the verse's place is kept: the verse itself is read again, so it shows the current translations,
// and a whole surah (all its translations) would not fit in one storage entry on Android
interface CachedRandomVerse {
    surahNumber: number;
    verseNumber: number;
    timestamp: number;
}

/** The day's verse from storage, or null when there is none or it can't be read (older, oversized entries included) */
const readCachedVerse = async (): Promise<{ surah: Surah; verse: VerseType; verseIndex: number } | null> => {
    try {
        const cached = await AsyncStorage.getItem(CACHE_KEY);
        if (!cached) return null;
        const entry = JSON.parse(cached) as Partial<CachedRandomVerse>;
        if (!entry.surahNumber || !entry.verseNumber || !entry.timestamp) return null;
        if (Date.now() - entry.timestamp >= CACHE_DURATION) return null;
        const surah = await loadSurah(entry.surahNumber);
        const verseIndex = surah ? surah.verses.findIndex(verse => verse.number === entry.verseNumber) : -1;
        if (!surah || verseIndex === -1) return null;
        return { surah, verse: surah.verses[verseIndex], verseIndex };
    } catch {
        return null;
    }
};

const CACHE_KEY = 'randomVerse';
const CACHE_DURATION = 24 * 60 * 60 * 1000; // 24 hours in milliseconds

export const RandomVerseScreen: React.FC<RandomVerseScreenProps> = ({ navigation, isDataAvailable }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { audioState, toggleVerse } = useGlobalAudio();
    const { goToSurahVerse } = useNavigationHelpers();

    const [currentVerse, setCurrentVerse] = useState<{
        surah: Surah;
        verse: VerseType;
        verseIndex: number;
    } | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isLoadingNew, setIsLoadingNew] = useState(false);
    const {
        downloading,
        downloadProgress,
        downloadStatus,
        downloadedBytes,
        totalBytes,
        handleDownloadData,
    } = useDownloadData({ isDataAvailable });

    // Slide animation when a new verse comes in
    const translateX = useRef(new Animated.Value(0)).current;
    const [isAnimating, setIsAnimating] = useState(false);
    const screenWidth = Dimensions.get('window').width;

    // Load cached verse or get a new one
    const loadRandomVerse = async (forceNew = false) => {
        if (forceNew) {
            setIsLoadingNew(true);
        } else {
            setIsLoading(true);
        }

        try {
            if (!forceNew) {
                // The same verse for 24 hours
                const cached = await readCachedVerse();
                if (cached) {
                    setCurrentVerse(cached);
                    return;
                }
            }

            // Get new random verse
            const randomVerseData = await getRandomVerse();
            if (randomVerseData) {
                setCurrentVerse(randomVerseData);

                // Cache the new verse
                const cacheData: CachedRandomVerse = {
                    surahNumber: randomVerseData.surah.number,
                    verseNumber: randomVerseData.verse.number,
                    timestamp: Date.now(),
                };
                await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(cacheData));
            }
        } catch (error) {
            console.error('Error loading random verse:', error);
        } finally {
            setIsLoading(false);
            setIsLoadingNew(false);
        }
    };

    useEffect(() => {
        if (!isDataAvailable) {
            return;
        }

        void loadRandomVerse();
    }, [isDataAvailable]);

    const handleNewRandomVerse = () => {
        if (!isLoadingNew && !isAnimating) {
            // Animate out current verse, then load new one
            setIsAnimating(true);
            Animated.timing(translateX, {
                toValue: -screenWidth,
                duration: 300,
                useNativeDriver: true,
            }).start(() => {
                void loadRandomVerse(true).then(() => {
                    // Reset position and animate in
                    translateX.setValue(screenWidth);
                    Animated.timing(translateX, {
                        toValue: 0,
                        duration: 300,
                        useNativeDriver: true,
                    }).start(() => {
                        setIsAnimating(false);
                    });
                });
            });
        }
    };

    const handleGoToSurah = () => {
        if (currentVerse) {
            void goToSurahVerse(currentVerse.surah.number, currentVerse.verseIndex);
        }
    };

    const handlePlayVerse = () => {
        if (currentVerse?.verse) {
            void toggleVerse(currentVerse.verse);
        }
    };

    // Every state keeps the header, so there is always a way back (loading and error states included)
    const header = (
        <AppHeader
            showReciter
            title={t('screenTitles.randomVerse')}
            showBackButton={true}
            onBackPress={navigation.goBack}
            showHomeButton={true}
            onHomePress={() => navigation.navigate('Main')}
        />
    );

    if (!isDataAvailable) {
        return (
            <SafeAreaView edges={['left', 'right']} style={common.container}>
                {header}
                <DownloadRequired
                    title={t('homeScreen.downloadTitle')}
                    description={t('homeScreen.downloadDescription')}
                    totalBytes={totalBytes}
                    downloading={downloading}
                    downloadProgress={downloadProgress}
                    downloadStatus={downloadStatus}
                    downloadedBytes={downloadedBytes}
                    onDownloadPress={handleDownloadData}
                />
            </SafeAreaView>
        );
    }

    if (isLoading) {
        return (
            <SafeAreaView edges={['left', 'right']} style={common.container}>
                {header}
                <LoadingView text={t('randomVerseScreen.loading')} />
            </SafeAreaView>
        );
    }

    if (!currentVerse) {
        return (
            <SafeAreaView edges={['left', 'right']} style={common.container}>
                {header}
                <ErrorView
                    text={t('randomVerseScreen.loadError')}
                    retryText={t('randomVerseScreen.retry')}
                    onRetry={() => {
                        // Show the loading state while retrying, not the unchanged error
                        setIsLoading(true);
                        void loadRandomVerse(true);
                    }}
                />
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            {header}

            <Animated.View style={[common.flex1, { transform: [{ translateX }] }]}>
                <ScrollView
                    style={common.flex1}
                    contentContainerStyle={styles.scrollContentContainer}
                    showsVerticalScrollIndicator={false}
                    scrollEnabled={!isAnimating}
                >
                    {/* Tapping the verse opens it in its surah */}
                    <TouchableOpacity ref={guideTarget('random-verse-card')} onPress={handleGoToSurah} activeOpacity={0.8}>
                        <Verse
                            verse={currentVerse.verse}
                            isPlaying={audioState.isPlaying && audioState.currentVerse?.id === currentVerse.verse.id}
                            onPlayPress={handlePlayVerse}
                            showMemorization={false}
                            showActions={false}
                            navigation={navigation}
                            label={t('randomVerseScreen.verseLabel', { surah: getSurahName(t, currentVerse.surah), verse: currentVerse.verse.number })}
                        />
                    </TouchableOpacity>
                </ScrollView>
            </Animated.View>

            <View ref={guideTarget('random-verse-new')} collapsable={false} style={styles.bottomActions}>
                <AppButton
                    title={t('randomVerseScreen.newVerseButton')}
                    icon={<Shuffle size={18} color={theme.headerText} />}
                    onPress={handleNewRandomVerse}
                    size="large"
                    loading={isLoadingNew}
                    disabled={isAnimating}
                />
            </View>
        </SafeAreaView>
    );
};
