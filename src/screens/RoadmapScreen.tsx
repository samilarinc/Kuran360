import React, { useMemo } from 'react';
import { Linking, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { MILESTONES, PHASES, PLANS, REPO_COMMIT_URL, RoadmapLang } from '@/data/roadmap';
import { createStyles } from './RoadmapScreen.styles';

interface RoadmapScreenProps {
    navigation: any;
}

const MONTHS: Record<RoadmapLang, string[]> = {
    tr: ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'],
    en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};

// Written out by hand: Hermes on older Androids has no full Intl month names
const formatDate = (date: string, lang: RoadmapLang, withDay = true) => {
    const [y, m, d] = date.split('-').map(Number);
    const month = MONTHS[lang][m - 1];
    if (!withDay) return `${month} ${y}`;
    return lang === 'en' ? `${month} ${d}, ${y}` : `${d} ${month} ${y}`;
};

export const RoadmapScreen: React.FC<RoadmapScreenProps> = ({ navigation }) => {
    const { t, i18n } = useTranslation();
    const { common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const lang: RoadmapLang = i18n.language?.startsWith('en') ? 'en' : 'tr';

    // Newest first: the running phase on top, and in each phase its latest step
    const phases = useMemo(
        () =>
            [...PHASES].reverse().map((phase) => ({
                ...phase,
                milestones: MILESTONES.filter((m) => m.date >= phase.from && (!phase.to || m.date <= phase.to)).reverse(),
            })),
        [],
    );
    const first = MILESTONES[0]?.date ?? PHASES[0].from;

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.roadmap')}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />
            <ScrollView contentContainerStyle={styles.content}>
                <View style={styles.hero}>
                    <Text style={styles.heroTitle} accessibilityRole="header">{t('roadmap.heroTitle')}</Text>
                    <Text style={styles.heroText}>{t('roadmap.heroText')}</Text>
                    <View style={styles.heroRule} />
                    <View style={styles.stats}>
                        <View style={styles.stat}>
                            <Text style={styles.statValue}>{formatDate(first, lang, false)}</Text>
                            <Text style={styles.statLabel}>{t('roadmap.statSince')}</Text>
                        </View>
                        <View style={styles.stat}>
                            <Text style={styles.statValue}>{MILESTONES.length}</Text>
                            <Text style={styles.statLabel}>{t('roadmap.statSteps')}</Text>
                        </View>
                        <View style={styles.stat}>
                            <Text style={styles.statValue}>3</Text>
                            <Text style={styles.statLabel}>{t('roadmap.statPlatforms')}</Text>
                        </View>
                    </View>
                </View>

                <Text style={styles.sectionLabel} accessibilityRole="header">{t('roadmap.plansTitle')}</Text>
                <View style={styles.plansCard}>
                    {PLANS.map((plan, i) => (
                        <View key={plan.title.tr} style={[styles.plan, i > 0 && styles.planDivider]}>
                            <View style={styles.chip}>
                                <Text style={styles.chipText}>{t(`roadmap.status.${plan.status}`)}</Text>
                            </View>
                            <Text style={styles.planTitle}>{plan.title[lang]}</Text>
                            <Text style={styles.planDetail}>{plan.detail[lang]}</Text>
                        </View>
                    ))}
                </View>

                <Text style={styles.sectionLabel} accessibilityRole="header">{t('roadmap.pastTitle')}</Text>
                <Text style={styles.sectionNote}>{t('roadmap.pastNote')}</Text>
                {phases.map((phase) => (
                    <View key={phase.number} style={styles.phase}>
                        <Text style={styles.phaseNumber}>{t('roadmap.phase', { number: phase.number })}</Text>
                        <Text style={styles.phaseName} accessibilityRole="header">{phase.name[lang]}</Text>
                        <Text style={styles.phaseDates}>
                            {formatDate(phase.from, lang, false)} – {phase.to ? formatDate(phase.to, lang, false) : t('roadmap.ongoing')}
                        </Text>
                        <Text style={styles.phaseText}>{phase.text[lang]}</Text>
                        <View style={styles.timeline}>
                            {phase.milestones.length > 1 && <View style={styles.rail} />}
                            {phase.milestones.map((m, i) => (
                                <View key={m.commit} style={styles.item}>
                                    <View style={[styles.dot, !phase.to && i === 0 && styles.dotCurrent]} />
                                    <View style={styles.itemMeta}>
                                        <Text style={styles.itemDate}>{formatDate(m.date, lang)}</Text>
                                        <Text
                                            style={styles.itemCommit}
                                            onPress={() => Linking.openURL(REPO_COMMIT_URL + m.commit)}
                                            accessibilityRole="link"
                                            accessibilityLabel={t('roadmap.commitLabel', { commit: m.commit })}
                                        >
                                            {m.commit}
                                        </Text>
                                    </View>
                                    <Text style={styles.itemTitle}>{m[lang].title}</Text>
                                    <Text style={styles.itemDetail}>{m[lang].detail}</Text>
                                </View>
                            ))}
                        </View>
                    </View>
                ))}
            </ScrollView>
        </SafeAreaView>
    );
};
