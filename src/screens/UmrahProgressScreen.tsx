import React, { useState } from 'react';
import { View, Text, TouchableOpacity, useWindowDimensions } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { TawafDiagram } from '@/components/TawafDiagram';
import { SayDiagram } from '@/components/SayDiagram';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createStyles } from './UmrahProgressScreen.styles';

interface UmrahProgressScreenProps {
    onNavigate: () => void;
    navigation?: any; // Optional for navigation to duas screen
}

interface UmrahState {
    tawafCount: number;
    sayCount: number;
    isIhram: boolean;
}

const STORAGE_KEY = '@umrah_progress';

export const UmrahProgressScreen: React.FC<UmrahProgressScreenProps> = ({ onNavigate, navigation }) => {
    const { common } = useTheme();
    const { t } = useTranslation();
    const [progress, setProgress] = useState<UmrahState>({
        tawafCount: 0,
        sayCount: 0,
        isIhram: false,
    });

    // Load progress from storage
    React.useEffect(() => {
        const loadProgress = async () => {
            try {
                const stored = await AsyncStorage.getItem(STORAGE_KEY);
                if (stored) {
                    setProgress(JSON.parse(stored));
                }
            } catch (error) {
                console.error('Error loading umrah progress:', error);
            }
        };
        loadProgress();
    }, []);

    // Save progress to storage
    const saveProgress = async (newProgress: UmrahState) => {
        try {
            await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(newProgress));
            setProgress(newProgress);
        } catch (error) {
            console.error('Error saving umrah progress:', error);
        }
    };

    const incrementTawaf = () => {
        if (progress.tawafCount < 7) {
            saveProgress({ ...progress, tawafCount: progress.tawafCount + 1 });
        }
    };

    const decrementTawaf = () => {
        if (progress.tawafCount > 0) {
            saveProgress({ ...progress, tawafCount: progress.tawafCount - 1 });
        }
    };

    const incrementSay = () => {
        if (progress.sayCount < 7) {
            saveProgress({ ...progress, sayCount: progress.sayCount + 1 });
        }
    };

    const decrementSay = () => {
        if (progress.sayCount > 0) {
            saveProgress({ ...progress, sayCount: progress.sayCount - 1 });
        }
    };

    const toggleIhram = () => {
        saveProgress({ ...progress, isIhram: !progress.isIhram });
    };

    const styles = useThemedStyles(createStyles);
    const { width } = useWindowDimensions();
    const diagramWidth = Math.min(width - 96, 300);
    // Odd walks go from Safa to Marwa; after the seventh the direction stays on that last one
    const toMerve = Math.min(progress.sayCount, 6) % 2 === 0;

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.umrahProgress')}
                showBackButton={true}
                onBackPress={onNavigate}
                showHomeButton={true}
                onHomePress={onNavigate}
            />
            <ScrollView style={common.contentLarge}>
                {/* Tawaf Progress */}
                <View style={styles.progressCard}>
                    <View style={[common.row, common.mbMd]}>
                        <Text style={styles.icon}>🕋</Text>
                        <Text style={[common.titleLarge, common.mb0]}>{t('umrahProgressScreen.tawaf')}</Text>
                    </View>
                    <TawafDiagram count={progress.tawafCount} size={diagramWidth} />
                    <Text style={styles.progressCount}>
                        {progress.tawafCount} / 7
                    </Text>
                    <View style={[common.row, common.gapMd]}>
                        <AppButton
                            title="−"
                            onPress={decrementTawaf}
                            variant="outline"
                            shape="circle"
                            size="large"
                            style={styles.adjustButton}
                            textStyle={styles.adjustButtonText}
                        />
                        <AppButton
                            title="+"
                            onPress={incrementTawaf}
                            variant="outline"
                            shape="circle"
                            size="large"
                            style={styles.adjustButton}
                            textStyle={styles.adjustButtonText}
                        />
                    </View>
                    {navigation && (
                        <AppButton
                            title={t('umrahProgressScreen.tawafDuas')}
                            onPress={() => navigation.navigate('UmrahDuas')}
                            variant="ghost"
                            style={styles.duaLink}
                            textStyle={common.textAccent}
                        />
                    )}
                </View>

                {/* Sa'y Progress */}
                <View style={styles.progressCard}>
                    <View style={[common.row, common.mbMd]}>
                        <Text style={styles.icon}>🏃‍♂️</Text>
                        <Text style={[common.titleLarge, common.mb0]}>{t('umrahProgressScreen.say')}</Text>
                    </View>
                    <Text style={styles.directionText}>
                        {toMerve ? t('umrahProgressScreen.safaToMerve') : t('umrahProgressScreen.merveToSafa')}
                    </Text>
                    <SayDiagram count={progress.sayCount} width={diagramWidth} />
                    <Text style={styles.progressCount}>
                        {progress.sayCount} / 7
                    </Text>
                    <View style={[common.row, common.gapMd]}>
                        <AppButton
                            title="−"
                            onPress={decrementSay}
                            variant="outline"
                            shape="circle"
                            size="large"
                            style={styles.adjustButton}
                            textStyle={styles.adjustButtonText}
                        />
                        <AppButton
                            title="+"
                            onPress={incrementSay}
                            variant="outline"
                            shape="circle"
                            size="large"
                            style={styles.adjustButton}
                            textStyle={styles.adjustButtonText}
                        />
                    </View>
                    {navigation && (
                        <AppButton
                            title={t('umrahProgressScreen.sayDuas')}
                            onPress={() => navigation.navigate('UmrahDuas')}
                            variant="ghost"
                            style={styles.duaLink}
                            textStyle={common.textAccent}
                        />
                    )}
                </View>

                {/* Ihram Status */}
                <TouchableOpacity
                    style={[
                        styles.ihramCard,
                        progress.isIhram ? styles.ihramCardActive : styles.ihramCardInactive,
                    ]}
                    onPress={toggleIhram}
                >
                    <Text style={styles.icon}>🌙</Text>
                    <Text style={[
                        styles.ihramText,
                        progress.isIhram ? styles.ihramTextActive : styles.ihramTextInactive,
                    ]}>
                        {progress.isIhram ? t('umrahProgressScreen.inIhram') : t('umrahProgressScreen.notInIhram')}
                    </Text>
                </TouchableOpacity>
                {navigation && (
                    <AppButton
                        title={t('umrahProgressScreen.ihramDuas')}
                        onPress={() => navigation.navigate('UmrahDuas')}
                        variant="ghost"
                        style={styles.duaLink}
                        textStyle={common.textAccent}
                    />
                )}
            </ScrollView>
        </SafeAreaView>
    );
};
