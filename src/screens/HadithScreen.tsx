import React, { useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { ArabicText } from '@/components/ArabicText';
import { ErrorView } from '@/components/ErrorView';
import { HadithColophon } from '@/components/HadithColophon';
import { LoadingView } from '@/components/LoadingView';
import { RuledHeading } from '@/components/RuledHeading';
import { ScrollView } from '@/components/Scrollable';
import { CommonStyles, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { externalLinkProps } from '@/navigation/webLinks';
import { getHadith, Hadith, HADITH_SOURCE_NAME, hadithLanguage, hadithSourceUrl } from '@/services/hadith';
import { FONT_SIZES, SPACING, Theme } from '@/theme';

type State = { status: 'loading' | 'error' | 'missing' } | { status: 'done'; hadith: Hadith };

interface HadithScreenProps {
    navigation: any;
    hadithNumber: number;
}

/** One hadith: its Arabic and translation, who recorded it and its grade, then the explanation and what it teaches. */
export const HadithScreen: React.FC<HadithScreenProps> = ({ navigation, hadithNumber }) => {
    const { common } = useTheme();
    const { t, i18n } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const language = hadithLanguage(i18n.language);
    const [state, setState] = useState<State>({ status: 'loading' });
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let cancelled = false;
        setState({ status: 'loading' });
        getHadith(language, hadithNumber)
            .then(hadith => { if (!cancelled) setState(hadith ? { status: 'done', hadith } : { status: 'missing' }); })
            .catch(() => { if (!cancelled) setState({ status: 'error' }); });
        return () => { cancelled = true; };
    }, [language, hadithNumber, attempt]);

    const sourceUrl = hadithSourceUrl(language, hadithNumber);

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('hadiths.one')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />
            {state.status === 'loading' && <LoadingView />}
            {state.status === 'missing' && <ErrorView text={t('hadiths.missing')} />}
            {state.status === 'error' && (
                <ErrorView text={t('hadiths.loadError')} retryText={t('hadiths.retry')} onRetry={() => setAttempt(n => n + 1)} />
            )}
            {state.status === 'done' && (
                <ScrollView style={common.flex1} contentContainerStyle={styles.content}>
                    <View style={styles.leaf}>
                        <ArabicText style={styles.arabic} selectable>{state.hadith.arabic}</ArabicText>
                        <View style={styles.divider}>
                            <View style={styles.rule} />
                            <View style={[common.diamondMark, styles.mark]} />
                            <View style={styles.rule} />
                        </View>
                        <Text style={styles.text} selectable>{state.hadith.text}</Text>
                        <HadithColophon attribution={state.hadith.attribution} grade={state.hadith.grade} centered />
                    </View>
                    {state.hadith.explanation !== '' && (
                        <>
                            <RuledHeading title={t('hadiths.explanation')} />
                            <Text style={common.mealText} selectable>{state.hadith.explanation}</Text>
                        </>
                    )}
                    {state.hadith.lessons.length > 0 && (
                        <>
                            <RuledHeading title={t('hadiths.lessons')} />
                            {state.hadith.lessons.map((lesson, i) => (
                                <View key={i} style={styles.lesson}>
                                    <View style={[common.diamondMark, styles.mark, styles.lessonMark]} />
                                    <Text style={[common.mealText, common.flex1]} selectable>{lesson}</Text>
                                </View>
                            ))}
                        </>
                    )}
                    <Text
                        style={[common.smallText, styles.credit]}
                        onPress={() => Linking.openURL(sourceUrl)}
                        accessibilityRole="link"
                        {...externalLinkProps(sourceUrl)}
                    >
                        {t('hadiths.source', { name: HADITH_SOURCE_NAME })}
                    </Text>
                </ScrollView>
            )}
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    content: {
        width: '100%',
        maxWidth: 720,
        alignSelf: 'center',
        padding: SPACING.md,
        paddingBottom: SPACING.xl,
    },
    // The narration itself is one leaf; the commentary under it sits on the page
    leaf: {
        ...common.infoCard,
        paddingHorizontal: SPACING.md,
        paddingTop: SPACING.lg,
        paddingBottom: SPACING.md,
    },
    // Prose rather than verse, so without the verse text's bold weight
    arabic: {
        fontSize: FONT_SIZES.arabic,
        lineHeight: FONT_SIZES.arabic * 1.9,
        textAlign: 'right',
        writingDirection: 'rtl',
        color: theme.text,
    },
    divider: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.md,
        marginVertical: SPACING.lg,
    },
    rule: {
        flex: 1,
        height: 1,
        backgroundColor: theme.accent + '55',
    },
    mark: {
        borderColor: theme.accent,
    },
    text: {
        ...common.mealText,
        fontSize: FONT_SIZES.translation + 3,
        lineHeight: (FONT_SIZES.translation + 3) * 1.6,
        marginBottom: SPACING.lg,
    },
    lesson: {
        flexDirection: 'row',
        gap: SPACING.md,
        marginBottom: SPACING.md,
    },
    // Level with the middle of the lesson's first line
    lessonMark: {
        marginTop: (common.mealText.lineHeight - common.diamondMark.height) / 2,
    },
    credit: {
        textAlign: 'center',
        paddingTop: SPACING.xl,
    },
});
