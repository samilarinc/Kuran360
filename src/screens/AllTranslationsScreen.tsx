import React, { useState, useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { ShareModal } from '@/components/ShareModal';
import { AppButton } from '@/components/AppButton';
import { ArabicText } from '@/components/ArabicText';
import { Badge } from '@/components/Badge';
import { SPACING, FONT_SIZES, Theme, RADIUS } from '@/theme';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { useSettings } from '@/contexts/SettingsContext';
import { Verse as VerseType, VerseShareData } from '@/types';
import { getSpacedArabicText } from '@/utils/arabicText';
import { TajweedVerseText } from '@/components/TajweedText';
import { getSurahNameByNumber } from '@/utils/surahName';
import { formatVerseNumber } from '@/utils/numerals';
import { shadow } from '@msarinc/ui';
import { guideTarget } from '@/services/guide';

interface AllTranslationsScreenProps {
    navigation: any;
    route: {
        params: {
            verse: VerseType;
        };
    };
}

export const AllTranslationsScreen: React.FC<AllTranslationsScreenProps> = ({ navigation, route }) => {
    const { verse } = route.params;
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const { settings } = useSettings();
    const [shareModalVisible, setShareModalVisible] = useState(false);
    const [selectedTranslation, setSelectedTranslation] = useState<string>(settings.favoriteTranslation);

    const surahName = useMemo(() => getSurahNameByNumber(t, verse.surahNumber), [t, verse.surahNumber]);

    // Mevcut olan tüm mealleri al
    const availableTranslations = useMemo(() => {
        if (!verse.allTranslations) return [];

        // Önce favori meali, sonra alfabetik sıralama
        const translations = Object.entries(verse.allTranslations);
        return translations.sort(([nameA], [nameB]) => {
            if (nameA === settings.favoriteTranslation) return -1;
            if (nameB === settings.favoriteTranslation) return 1;
            return nameA.localeCompare(nameB, 'tr');
        });
    }, [verse.allTranslations, settings.favoriteTranslation]);

    // Seçilen meal ile share data oluştur
    const shareData: VerseShareData = useMemo(() => {
        const translation = verse.allTranslations?.[selectedTranslation] || verse.translation || '';

        return {
            arabicText: getSpacedArabicText(verse),
            translation: translation,
            surahName: surahName,
            verseNumber: verse.number,
            surahNumber: verse.surahNumber,
        };
    }, [verse, selectedTranslation, surahName]);

    const handleShare = (translationName: string) => {
        setSelectedTranslation(translationName);
        setShareModalVisible(true);
    };

    const styles = useThemedStyles(createStyles);

    if (availableTranslations.length === 0) {
        return (
            <SafeAreaView edges={['left', 'right']} style={common.container}>
                <AppHeader
                    title={t('screenTitles.allTranslations')}
                    showBackButton={true}
                    onBackPress={() => navigation.goBack()}
                    showHomeButton={true}
                    onHomePress={() => navigation.navigate('Main')}
                />
                <View style={common.emptyState}>
                    <Text style={styles.emptyStateText}>
                        {t('allTranslationsScreen.noTranslationsFound')}
                    </Text>
                </View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.allTranslations')}
                subtitle={t('allTranslationsScreen.verseSubtitle', { surahName, verseNumber: formatVerseNumber(verse.number, settings.verseNumberStyle) })}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />

            <ScrollView keepPlace="visit" style={common.flex1} contentContainerStyle={common.pbXl} showsVerticalScrollIndicator={false}>
                {/* Ayet Header */}
                <View style={styles.verseHeader}>
                    <ArabicText style={styles.arabicText}>
                        <TajweedVerseText verse={verse} />
                    </ArabicText>
                    <View style={[common.rowBetween, common.mtSm]}>
                        <Text style={styles.surahInfo}>
                            {surahName}
                        </Text>
                        <Badge variant="plain" color={theme.accent} label={t('allTranslationsScreen.verseBadge', { verseNumber: formatVerseNumber(verse.number, settings.verseNumberStyle) })} />
                    </View>
                </View>

                {/* Meal Listesi */}
                <View style={common.flex1}>
                    {availableTranslations.map(([translationName, translationText], index) => {
                        const isFavorite = translationName === settings.favoriteTranslation;

                        return (
                            <View
                                key={translationName}
                                ref={index === 0 ? guideTarget('all-translations-first') : undefined}
                                collapsable={index === 0 ? false : undefined}
                                style={[
                                    styles.translationItem,
                                    isFavorite && styles.favoriteTranslationItem
                                ]}
                            >
                                <View style={[common.rowBetween, common.mbSm]}>
                                    <Text style={[
                                        common.textAccent,
                                        common.flex1,
                                        isFavorite && styles.favoriteTranslationName
                                    ]}>
                                        {translationName}
                                    </Text>
                                    <AppButton
                                        title={t('allTranslationsScreen.share')}
                                        onPress={() => handleShare(translationName)}
                                        variant="secondary"
                                        size="small"
                                        style={styles.shareButton}
                                    />
                                </View>
                                <Text style={[
                                    styles.translationText,
                                    isFavorite && styles.favoriteTranslationText
                                ]}>
                                    {translationText}
                                </Text>
                            </View>
                        );
                    })}
                </View>
            </ScrollView>

            {/* Share Modal */}
            <ShareModal
                isVisible={shareModalVisible}
                onClose={() => setShareModalVisible(false)}
                verseData={shareData}
                translationKey={selectedTranslation}
            />
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => {

    return StyleSheet.create({
    verseHeader: {
        backgroundColor: theme.cardBackground,
        padding: SPACING.lg,
        borderBottomWidth: 1,
        borderBottomColor: theme.border,
    },
    arabicText: {
        ...common.arabicText,
        marginBottom: SPACING.sm,
    },
    surahInfo: {
        fontSize: FONT_SIZES.medium,
        color: theme.textSecondary,
        fontWeight: '600',
    },
    translationItem: {
        ...common.card,
        marginHorizontal: SPACING.md,
        marginTop: SPACING.xs,
        marginBottom: SPACING.xs,
        padding: SPACING.md,
        borderRadius: RADIUS.md,
        borderLeftWidth: 4,
        borderLeftColor: theme.primary,
        ...shadow({ opacity: 0.1, radius: 2, offset: { width: 0, height: 1 }, elevation: 2 }),
    },
    favoriteTranslationItem: {
        backgroundColor: theme.accent + '10',
        borderLeftColor: theme.accent,
    },
    favoriteTranslationName: {
        color: theme.accent,
        fontWeight: '700',
    },
    translationText: {
        ...common.mealText,
    },
    favoriteTranslationText: {},
    shareButton: {
        marginLeft: SPACING.sm,
    },
    emptyStateText: {
        ...common.emptyStateText,
        fontStyle: 'normal',
    },
    });
};
