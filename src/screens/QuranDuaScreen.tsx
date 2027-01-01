import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { BookOpen, ChevronLeft, ChevronRight, Play, Square } from 'lucide-react-native';
import { AppHeader } from '@/components/AppHeader';
import { DownloadRequired } from '@/components/DownloadRequired';
import { ErrorView } from '@/components/ErrorView';
import { LoadingView } from '@/components/LoadingView';
import { ScrollView } from '@/components/Scrollable';
import { Verse } from '@/components/Verse';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { CommonStyles, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { getRangeLabel } from '@/data/myVersesPresets';
import { loadSurah } from '@/data/quranData';
import { DuaGroup, duaNeighbors, duaRange, QuranDua } from '@/data/quranDuas';
import { useDownloadData } from '@/hooks/useDownloadData';
import { screenLinkProps } from '@/navigation/webLinks';
import { FONT_SIZES, SPACING, Theme, TOUCH } from '@/theme';
import { Surah } from '@/types';
import { guideTarget } from '@/services/guide';

interface QuranDuaScreenProps {
    navigation: any;
    dua: QuranDua;
    /** The list it was opened from, which previous and next move through */
    group?: DuaGroup;
    onShowDua: (id: string) => void;
    isDataAvailable: boolean;
}

/** One dua of the Quran: who made it and when, then its verses; previous and next stay at the foot of the page. */
export const QuranDuaScreen: React.FC<QuranDuaScreenProps> = ({ navigation, dua, group, onShowDua, isDataAvailable }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const download = useDownloadData({ isDataAvailable });
    const { goToSurahVerse } = useNavigationHelpers();
    const { audioState, toggleVerse, togglePlayPause, startRepeat, stop, repeatSession } = useGlobalAudio();
    const [loaded, setLoaded] = useState<Surah | null>(null);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);

    const { surah, from, to } = duaRange(dua);

    useEffect(() => {
        if (!isDataAvailable) return;
        let cancelled = false;
        setFailed(false);
        loadSurah(surah)
            .then(result => {
                if (cancelled) return;
                if (result) setLoaded(result);
                else setFailed(true);
            })
            .catch(error => {
                console.error('Error loading surah for a Quran dua:', surah, error);
                if (!cancelled) setFailed(true);
            });
        return () => { cancelled = true; };
    }, [isDataAvailable, surah, attempt]);

    // The surah of the dua shown before stays in state until the new one is read
    const verses = loaded?.number === surah ? loaded.verses.filter(v => v.number >= from && v.number <= to) : null;
    const { previous, next } = duaNeighbors(dua.id, group);

    const inSession = repeatSession?.surah === surah && repeatSession.plan.start === from && repeatSession.plan.end === to;
    const playing = inSession && (audioState.isPlaying || audioState.isLoading);

    /** Plays the dua once through, stops it, or goes on from where it was paused */
    const toggleDua = () => {
        if (playing) void stop();
        else if (inSession) void togglePlayPause();
        else void startRepeat(surah, { start: from, end: to, perVerse: 1, rangeCycles: 1, gapMs: 0 });
    };

    const PlayIcon = playing ? Square : Play;

    const renderStep = (target: QuranDua | undefined, label: string, forward: boolean) => {
        // An empty half keeps the other one on its side
        if (!target) return <View style={common.flex1} />;
        const reference = getRangeLabel(t, duaRange(target));
        const Icon = forward ? ChevronRight : ChevronLeft;
        return (
            <TouchableOpacity
                style={[styles.step, forward && styles.stepForward]}
                onPress={() => onShowDua(target.id)}
                activeOpacity={0.6}
                accessibilityRole="button"
                accessibilityLabel={`${label}: ${reference}`}
            >
                <Icon size={20} color={theme.iconPrimary} />
                <Text style={[styles.actionText, styles.stepText]} numberOfLines={1}>{reference}</Text>
            </TouchableOpacity>
        );
    };

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                showReciter
                title={t(`quranDuas.people.${dua.who}`)}
                subtitle={getRangeLabel(t, { surah, from, to })}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />
            {/* Keyed by the dua, so each one opens at its top */}
            <ScrollView keepPlace="visit" key={dua.id} style={common.flex1} contentContainerStyle={styles.content}>
                <Text style={[common.mealText, styles.context]}>{t(`quranDuas.items.${dua.id}`)}</Text>
                {!isDataAvailable ? (
                    <DownloadRequired
                        title={t('quranDuas.downloadTitle')}
                        description={t('quranDuas.downloadDescription')}
                        totalBytes={download.totalBytes}
                        downloading={download.downloading}
                        downloadProgress={download.downloadProgress}
                        downloadStatus={download.downloadStatus}
                        downloadedBytes={download.downloadedBytes}
                        onDownloadPress={download.handleDownloadData}
                    />
                ) : failed ? (
                    <ErrorView text={t('quranDuas.loadError')} retryText={t('quranDuas.retry')} onRetry={() => setAttempt(n => n + 1)} />
                ) : !verses ? (
                    <LoadingView />
                ) : (
                    <>
                        <View style={styles.actions}>
                            {/* A single verse has its own play button on its card */}
                            {to > from && (
                                <TouchableOpacity ref={guideTarget('quran-dua-listen')} style={styles.action} onPress={toggleDua} activeOpacity={0.6} accessibilityRole="button">
                                    <PlayIcon size={14} color={theme.iconPrimary} fill={theme.iconPrimary} />
                                    <Text style={styles.actionText}>{t(playing ? 'quranDuas.stop' : 'quranDuas.listen')}</Text>
                                </TouchableOpacity>
                            )}
                            <TouchableOpacity
                                ref={guideTarget('quran-dua-open')}
                                style={styles.action}
                                onPress={() => goToSurahVerse(surah, from - 1)}
                                activeOpacity={0.6}
                                accessibilityRole="link"
                                {...screenLinkProps}
                            >
                                <BookOpen size={16} color={theme.iconPrimary} />
                                <Text style={styles.actionText}>{t('quranDuas.openVerse')}</Text>
                            </TouchableOpacity>
                        </View>
                        {verses.map(verse => (
                            <Verse
                                key={verse.id}
                                verse={verse}
                                isPlaying={audioState.isPlaying && audioState.currentVerse?.id === verse.id}
                                onPlayPress={toggleVerse}
                                showMemorization={false}
                                navigation={navigation}
                            />
                        ))}
                    </>
                )}
            </ScrollView>
            <View ref={guideTarget('quran-dua-steps')} collapsable={false} style={styles.foot}>
                <View style={styles.steps}>
                    {renderStep(previous, t('quranDuas.previous'), false)}
                    {renderStep(next, t('quranDuas.next'), true)}
                </View>
            </View>
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    // Vertical only: the verse cards bring their own side margin, like in the reader
    content: {
        flexGrow: 1,
        width: '100%',
        maxWidth: 720,
        alignSelf: 'center',
        paddingTop: SPACING.md,
        paddingBottom: SPACING.xl,
    },
    context: {
        marginHorizontal: SPACING.md,
    },
    actions: {
        ...common.row,
        flexWrap: 'wrap',
        columnGap: SPACING.xl,
        marginHorizontal: SPACING.md,
    },
    action: {
        ...common.row,
        gap: SPACING.sm,
        minHeight: TOUCH.min,
    },
    actionText: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        color: theme.iconPrimary,
    },
    foot: {
        borderTopWidth: 1,
        borderTopColor: theme.accent + '55',
    },
    steps: {
        ...common.row,
        width: '100%',
        maxWidth: 720,
        alignSelf: 'center',
        gap: SPACING.md,
        paddingHorizontal: SPACING.md,
    },
    step: {
        ...common.row,
        flex: 1,
        gap: SPACING.xs,
        minHeight: TOUCH.primary,
    },
    // Mirrored, so its arrow points outward at the right edge
    stepForward: {
        flexDirection: 'row-reverse',
    },
    stepText: {
        flexShrink: 1,
    },
});
