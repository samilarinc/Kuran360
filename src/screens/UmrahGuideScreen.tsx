import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp, Navigation } from 'lucide-react-native';
import { AppHeader } from '@/components/AppHeader';
import { ChecklistLink } from '@/components/ChecklistSection';
import { UmrahDuaText } from '@/components/UmrahDuaText';
import { UMRAH_DUAS, type UmrahDua } from '@/data/umrahDuas';
import { UMRAH_SCHOOLS, UMRAH_STEPS, UMRAH_TOPICS, UmrahGuidePoint, UmrahSchool, pointText } from '@/data/umrahGuide';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';

const SCHOOL_KEY = '@umrah_guide_school';
const MARK = 30;

const DUAS_BY_ID = new Map<string, UmrahDua>(UMRAH_DUAS.flatMap(c => c.duas).map(d => [d.id, d]));

export const UmrahGuideScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const [school, setSchool] = useState<UmrahSchool>('hanafi');
    const [open, setOpen] = useState<string | null>(UMRAH_STEPS[0].id);
    const [openDua, setOpenDua] = useState<string | null>(null);

    useEffect(() => {
        AsyncStorage.getItem(SCHOOL_KEY)
            .then(saved => { if (saved === 'hanafi' || saved === 'shafii') setSchool(saved); })
            .catch(() => {});
    }, []);

    const chooseSchool = (next: UmrahSchool) => {
        setSchool(next);
        AsyncStorage.setItem(SCHOOL_KEY, next).catch(() => {});
    };

    const toggle = (id: string) => {
        setOpen(open === id ? null : id);
        setOpenDua(null);
    };

    const chevron = (expanded: boolean, size = 20) => expanded
        ? <ChevronUp size={size} color={theme.textSecondary} />
        : <ChevronDown size={size} color={theme.textSecondary} />;

    const renderPoints = (key: string) => {
        const points = t(key, { returnObjects: true }) as unknown as UmrahGuidePoint[];
        return points.map((point, i) => (
            <View key={i} style={styles.point}>
                <View style={[common.diamondMark, styles.bullet]} />
                <View style={common.flex1}>
                    {point.title ? <Text style={styles.pointTitle}>{point.title}</Text> : null}
                    <Text style={styles.pointText}>{pointText(point, school)}</Text>
                </View>
            </View>
        ));
    };

    const renderDua = (id: string) => {
        const dua = DUAS_BY_ID.get(id);
        if (!dua) return null;
        const expanded = openDua === id;
        return (
            <View key={id} style={styles.dua}>
                <TouchableOpacity
                    style={[common.rowBetween, common.gapSm, styles.duaHeader]}
                    onPress={() => setOpenDua(expanded ? null : id)}
                    accessibilityRole="button"
                    accessibilityState={{ expanded }}
                >
                    <Text style={[common.textAccent, common.flex1]}>{t(`umrahDuasScreen.duas.${id}.title`)}</Text>
                    {chevron(expanded, 18)}
                </TouchableOpacity>
                {expanded && <UmrahDuaText dua={dua} />}
            </View>
        );
    };

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.umrahGuide')}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />
            <ScrollView style={common.flex1} contentContainerStyle={common.listContent}>
                <View style={[common.segmented, common.mbMd]} accessibilityRole="radiogroup">
                    {UMRAH_SCHOOLS.map(s => {
                        const active = school === s;
                        return (
                            <TouchableOpacity
                                key={s}
                                style={[common.segment, active && common.segmentActive]}
                                onPress={() => chooseSchool(s)}
                                activeOpacity={0.8}
                                accessibilityRole="radio"
                                accessibilityState={{ checked: active }}
                            >
                                <Text style={[common.segmentText, active && common.segmentTextActive]}>
                                    {t(`umrahGuideScreen.schools.${s}`)}
                                </Text>
                                {active && <View style={common.segmentGilding} />}
                            </TouchableOpacity>
                        );
                    })}
                </View>

                {UMRAH_STEPS.map((step, i) => {
                    const expanded = open === step.id;
                    const key = `umrahGuideScreen.steps.${step.id}`;
                    return (
                        <View key={step.id} style={styles.step}>
                            <View style={styles.rail}>
                                <View style={[styles.mark, expanded && styles.markOpen]}>
                                    <Text style={[styles.markText, expanded && styles.markTextOpen]}>{i + 1}</Text>
                                </View>
                                {i < UMRAH_STEPS.length - 1 && <View style={styles.path} />}
                            </View>
                            <View style={[common.flex1, styles.stepBody]}>
                                <TouchableOpacity
                                    style={[common.rowBetween, common.gapSm, styles.stepHeader]}
                                    onPress={() => toggle(step.id)}
                                    accessibilityRole="button"
                                    accessibilityState={{ expanded }}
                                >
                                    <Text style={[styles.stepTitle, common.flex1]}>{t(`${key}.title`)}</Text>
                                    {step.ruled && <Text style={styles.ruling}>{t(`${key}.ruling.${school}`)}</Text>}
                                    {chevron(expanded)}
                                </TouchableOpacity>
                                {expanded && (
                                    <View style={styles.stepContent}>
                                        {renderPoints(`${key}.points`)}
                                        {step.duaIds.map(renderDua)}
                                        {step.counter && (
                                            <View style={styles.counter}>
                                                <ChecklistLink
                                                    label={t('screenTitles.umrahProgress')}
                                                    icon={<Navigation size={12} color={theme.iconPrimary} />}
                                                    onPress={() => navigation.navigate('UmrahProgress')}
                                                />
                                            </View>
                                        )}
                                    </View>
                                )}
                            </View>
                        </View>
                    );
                })}

                <View style={[common.groupCard, styles.topics]}>
                    {UMRAH_TOPICS.map(({ id, Icon }, i) => {
                        const expanded = open === id;
                        return (
                            <View key={id} style={i > 0 && common.listRowDivider}>
                                <TouchableOpacity
                                    style={common.listRow}
                                    onPress={() => toggle(id)}
                                    accessibilityRole="button"
                                    accessibilityState={{ expanded }}
                                >
                                    <Icon size={20} color={theme.accent} />
                                    <Text style={[styles.topicTitle, common.flex1]}>{t(`umrahGuideScreen.topics.${id}.title`)}</Text>
                                    {chevron(expanded)}
                                </TouchableOpacity>
                                {expanded && <View style={styles.topicContent}>{renderPoints(`umrahGuideScreen.topics.${id}.points`)}</View>}
                            </View>
                        );
                    })}
                </View>

                <Text style={[common.smallText, styles.source]}>{t('umrahGuideScreen.source')}</Text>
            </ScrollView>
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    step: {
        flexDirection: 'row',
        gap: SPACING.md,
    },
    rail: {
        width: MARK,
        alignItems: 'center',
        paddingTop: (48 - MARK) / 2,
    },
    mark: {
        width: MARK,
        height: MARK,
        borderRadius: MARK / 2,
        borderWidth: 1.5,
        borderColor: theme.accent,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.cardBackground,
    },
    markOpen: {
        backgroundColor: theme.featured,
        borderColor: theme.featuredBorder,
    },
    markText: {
        fontSize: FONT_SIZES.small,
        fontWeight: '700',
        color: theme.accent,
    },
    markTextOpen: {
        color: theme.featuredIcon,
    },
    // Runs past the step's end to meet the next mark
    path: {
        flex: 1,
        width: 1.5,
        marginBottom: -(48 - MARK) / 2,
        backgroundColor: theme.accent,
        opacity: 0.5,
    },
    stepBody: {
        paddingBottom: SPACING.sm,
    },
    stepHeader: {
        minHeight: 48,
    },
    stepTitle: {
        fontSize: FONT_SIZES.large,
        fontWeight: 'bold',
        color: theme.text,
    },
    ruling: {
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
        color: theme.accent,
    },
    stepContent: {
        paddingBottom: SPACING.md,
    },
    point: {
        flexDirection: 'row',
        gap: SPACING.sm,
        marginBottom: SPACING.md,
    },
    bullet: {
        width: 6,
        height: 6,
        marginTop: 9,
        borderColor: theme.accent,
    },
    pointTitle: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        lineHeight: 24,
        color: theme.text,
    },
    pointText: {
        fontSize: FONT_SIZES.medium,
        lineHeight: 24,
        color: theme.text,
    },
    dua: {
        marginBottom: SPACING.sm,
        paddingHorizontal: SPACING.md,
        borderRadius: RADIUS.md,
        borderWidth: 1,
        borderColor: theme.border,
        backgroundColor: theme.cardBackground,
    },
    duaHeader: {
        minHeight: 44,
        paddingVertical: SPACING.sm,
    },
    counter: {
        flexDirection: 'row',
        marginLeft: -SPACING.sm,
        marginTop: SPACING.xs,
    },
    topics: {
        marginTop: SPACING.md,
    },
    topicTitle: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        color: theme.text,
    },
    topicContent: {
        paddingHorizontal: SPACING.md,
        paddingTop: SPACING.xs,
    },
    source: {
        marginTop: SPACING.md,
        textAlign: 'center',
    },
});
