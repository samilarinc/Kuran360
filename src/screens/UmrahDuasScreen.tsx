import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, useWindowDimensions } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { AppHeader } from '@/components/AppHeader';
import { UmrahDuaText } from '@/components/UmrahDuaText';
import { UMRAH_DUAS, tawafLapDuas } from '@/data/umrahDuas';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useUmrahProgress } from '@/hooks/useUmrahProgress';
import type { UmrahProgress } from '@/services/umrahProgress';
import { LAPS } from '@/utils/tawafTracker';
import { currentStep, hasUnfinishedCount, UmrahProgressStep } from '@/utils/umrahSteps';
import { FONT_SIZES, LINE_HEIGHTS, SPACING, Theme, TOUCH } from '@/theme';
import { guideTarget } from '@/services/guide';

/** From here the stages stand on the left and the duas are read beside them */
const TWO_COLUMNS_FROM = 900;
const LAP_NUMBERS = Array.from({ length: LAPS }, (_, i) => i + 1);

const STAGE_OF_STEP: Record<UmrahProgressStep, string> = {
    talbiyah: 'ihram',
    tawaf: 'tawaf',
    prayer: 'makam',
    say: 'say',
    haircut: 'haircut',
};

const stageOf = (progress: UmrahProgress | null): string =>
    progress && (progress.isIhram || hasUnfinishedCount(progress)) ? STAGE_OF_STEP[currentStep(progress)] : UMRAH_DUAS[0].id;

interface UmrahDuasScreenProps {
    onNavigate: () => void;
    navigation: any;
    params?: { stage?: string };
}

/** Opened on `params.stage` when it is given, else where the umrah under way has come to */
export const UmrahDuasScreen: React.FC<UmrahDuasScreenProps> = ({ onNavigate, navigation, params }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const wide = useWindowDimensions().width >= TWO_COLUMNS_FROM;
    const progress = useUmrahProgress();
    const tawafCount = progress?.tawafCount ?? 0;

    const [pickedStage, setPickedStage] = useState(params?.stage);
    /** A lap chosen by hand holds only until the counter counts another */
    const [pickedLap, setPickedLap] = useState<{ lap: number; at: number } | null>(null);

    const stage = UMRAH_DUAS.find(({ id }) => id === (pickedStage ?? stageOf(progress))) ?? UMRAH_DUAS[0];
    const previous = UMRAH_DUAS[UMRAH_DUAS.indexOf(stage) - 1];
    const next = UMRAH_DUAS[UMRAH_DUAS.indexOf(stage) + 1];
    const isTawaf = stage.id === 'tawaf';
    // A finished tawaf stays on its last lap, where the closing dua is
    const lap = pickedLap?.at === tawafCount ? pickedLap.lap : Math.min(tawafCount + 1, LAPS);
    const duas = isTawaf ? tawafLapDuas(lap) : stage.duas;

    const page = useRef<ScrollView>(null);
    const strip = useRef<ScrollView>(null);
    const stageX = useRef<Record<string, number>>({});

    useEffect(() => {
        page.current?.scrollTo({ y: 0, animated: false });
    }, [stage.id, lap]);

    const revealStage = (id: string) => {
        const x = stageX.current[id];
        if (x !== undefined) strip.current?.scrollTo({ x: Math.max(0, x - SPACING.xl), animated: false });
    };
    useEffect(() => revealStage(stage.id), [stage.id]);

    const stageName = (id: string) => t(`umrahDuasScreen.stages.${id}`);
    const pickLap = (value: number) => setPickedLap({ lap: value, at: tawafCount });

    const stages = UMRAH_DUAS.map(({ id }) => {
        const active = id === stage.id;
        return (
            <TouchableOpacity
                key={id}
                ref={active ? guideTarget('umrah-duas-stage') : undefined}
                style={[styles.stage, wide && styles.stageWide]}
                onPress={() => setPickedStage(id)}
                onLayout={e => {
                    stageX.current[id] = e.nativeEvent.layout.x;
                    if (active) revealStage(id);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
            >
                <View>
                    <Text style={[styles.stageText, active && styles.stageTextActive]}>{stageName(id)}</Text>
                    <View style={[styles.gilding, active && styles.gildingActive]} />
                </View>
            </TouchableOpacity>
        );
    });

    const laps = (
        <View ref={guideTarget('umrah-duas-lap')} collapsable={false} style={styles.laps}>
            <Text style={common.textStrong}>{t('umrahDuasScreen.lap')}</Text>
            <View style={[common.segmented, common.flex1]} accessibilityRole="radiogroup" accessibilityLabel={t('umrahDuasScreen.lap')}>
                {LAP_NUMBERS.map(value => {
                    const active = value === lap;
                    return (
                        <TouchableOpacity
                            key={value}
                            style={[common.segment, styles.lap, active && common.segmentActive]}
                            onPress={() => pickLap(value)}
                            activeOpacity={0.8}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: active }}
                        >
                            <Text style={[common.segmentText, styles.lapText, active && common.segmentTextActive]}>{value}</Text>
                            {active && <View style={common.segmentGilding} />}
                        </TouchableOpacity>
                    );
                })}
            </View>
        </View>
    );

    const renderStep = (forward: boolean) => {
        const toLap = lap + (forward ? 1 : -1);
        const toStage = forward ? next : previous;
        const staysInTawaf = isTawaf && toLap >= 1 && toLap <= LAPS;
        // An empty half keeps the other one on its side
        if (!staysInTawaf && !toStage) return <View style={common.flex1} />;
        const name = staysInTawaf ? t(`umrahDuasScreen.duas.lap-${toLap}.title`).split(':')[0] : stageName(toStage.id);
        const Icon = forward ? ChevronRight : ChevronLeft;
        return (
            <TouchableOpacity
                style={[styles.step, forward && styles.stepForward]}
                onPress={() => {
                    if (staysInTawaf) {
                        pickLap(toLap);
                        return;
                    }
                    // Back into the tawaf is back to its end
                    if (!forward && toStage.id === 'tawaf') pickLap(LAPS);
                    setPickedStage(toStage.id);
                }}
                accessibilityRole="button"
                accessibilityLabel={`${t(forward ? 'quranDuas.next' : 'quranDuas.previous')}: ${name}`}
            >
                <Icon size={20} color={theme.iconPrimary} />
                <Text style={styles.stepText}>{name}</Text>
            </TouchableOpacity>
        );
    };

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.umrahDuas')}
                showBackButton={true}
                onBackPress={onNavigate}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />
            {/* Nothing until the progress is read, or another stage would show for a moment */}
            {progress && <View style={[common.flex1, wide && styles.columns]}>
                {wide ? (
                    <ScrollView style={styles.side} contentContainerStyle={styles.sideContent} accessibilityRole="tablist">
                        {stages}
                    </ScrollView>
                ) : (
                    <ScrollView
                        ref={strip}
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        style={styles.strip}
                        contentContainerStyle={styles.stripContent}
                        accessibilityRole="tablist"
                    >
                        {stages}
                    </ScrollView>
                )}
                <View style={[common.flex1, wide && styles.reading]}>
                    {isTawaf && laps}
                    <ScrollView ref={page} style={common.flex1} contentContainerStyle={styles.page}>
                        {duas.map(dua => (
                            <View key={dua.id} style={[common.groupCard, styles.dua]}>
                                <Text style={styles.duaTitle} accessibilityRole="header">{t(`umrahDuasScreen.duas.${dua.id}.title`)}</Text>
                                <UmrahDuaText dua={dua} />
                            </View>
                        ))}
                        <View style={styles.steps}>
                            {renderStep(false)}
                            {renderStep(true)}
                        </View>
                        <Text style={[common.smallText, styles.source]}>{t('umrahDuasScreen.source')}</Text>
                    </ScrollView>
                </View>
            </View>}
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    columns: {
        flexDirection: 'row',
        width: '100%',
        maxWidth: 980,
        alignSelf: 'center',
    },
    side: {
        flexGrow: 0,
        width: 240,
    },
    sideContent: {
        paddingVertical: SPACING.lg,
    },
    reading: {
        maxWidth: 720,
    },
    strip: {
        flexGrow: 0,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: theme.border,
    },
    stripContent: {
        paddingHorizontal: SPACING.sm,
    },
    stage: {
        minHeight: TOUCH.min,
        justifyContent: 'center',
        paddingHorizontal: SPACING.sm + SPACING.xs,
    },
    stageWide: {
        alignItems: 'flex-start',
    },
    stageText: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        color: theme.textSecondary,
    },
    stageTextActive: {
        color: theme.text,
    },
    // Kept under every stage, so choosing one moves nothing
    gilding: {
        height: 2,
        marginTop: SPACING.xs,
        borderRadius: 1,
    },
    gildingActive: {
        backgroundColor: theme.accent,
    },
    laps: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.md,
        paddingHorizontal: SPACING.md,
        paddingTop: SPACING.md,
        paddingBottom: SPACING.sm,
    },
    lap: {
        minHeight: TOUCH.min,
        paddingHorizontal: 0,
    },
    lapText: {
        fontSize: FONT_SIZES.medium,
    },
    page: {
        padding: SPACING.md,
        paddingBottom: SPACING.xl,
        gap: SPACING.md,
    },
    dua: {
        gap: SPACING.sm,
        paddingHorizontal: SPACING.md,
        paddingTop: SPACING.md,
    },
    duaTitle: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '700',
        color: theme.accent,
    },
    steps: {
        flexDirection: 'row',
        gap: SPACING.md,
    },
    step: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.xs,
        minHeight: TOUCH.primary,
    },
    // Mirrored, so its arrow points outward at the right edge
    stepForward: {
        flexDirection: 'row-reverse',
    },
    stepText: {
        flexShrink: 1,
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        color: theme.iconPrimary,
    },
    source: {
        lineHeight: LINE_HEIGHTS.small,
    },
});
