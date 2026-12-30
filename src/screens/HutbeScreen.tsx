import React, { useEffect, useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import { useTranslation } from 'react-i18next';
import { Check, Copy, Library, Share2, type LucideIcon } from 'lucide-react-native';
import { FontSizeToggle } from '@msarinc/ui';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { ArabicText } from '@/components/ArabicText';
import { DhikrAudioBar } from '@/components/DhikrAudioBar';
import { ErrorView } from '@/components/ErrorView';
import { LoadingView } from '@/components/LoadingView';
import { ScrollView } from '@/components/Scrollable';
import { SermonText, verseKey } from '@/components/SermonText';
import { READING_FONT_SIZE, TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { useDataAvailability } from '@/contexts/DataAvailabilityContext';
import { useSettings } from '@/contexts/SettingsContext';
import { CommonStyles, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { loadVerse } from '@/data/quranData';
import { useDhikrAudio } from '@/hooks/useDhikrAudio';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useScreenScroll } from '@/hooks/useScreenState';
import { copyToClipboard, externalLinkProps, screenLinkProps } from '@/navigation/webLinks';
import { buildSermonText, OpenedSermon, openSermon, Sermon, SERMON_SOURCE_NAME } from '@/services/hutbe';
import { FONT_SIZES, SPACING, Theme } from '@/theme';
import type { Verse } from '@/types';
import { getSpacedArabicText } from '@/utils/arabicText';
import { ShareService } from '@/utils/shareUtils';
import { fromIsoDate } from '@/utils/umrahTrip';
import { guideTarget } from '@/services/guide';

type State = { status: 'loading' | 'error' | 'missing' } | ({ status: 'done' } & OpenedSermon);

const COPIED_MS = 2000;
const BASMALA = { surah: 1, verse: 1 };

/** Where each recording was left, so listening goes on after looking at a verse */
const leftAt = new Map<string, number>();

const openPdf = (url: string) => void (Platform.OS === 'web' ? Linking.openURL(url) : WebBrowser.openBrowserAsync(url));

const loadSermonVerses = async (sermon: Sermon): Promise<Map<string, Verse>> => {
    const wanted = [BASMALA, ...sermon.notes.flatMap(note => note.verses ?? []).flatMap(({ surah, from, to }) =>
        Array.from({ length: to - from + 1 }, (_, i) => ({ surah, verse: from + i })))];
    const found = await Promise.all(wanted.map(({ surah, verse }) => loadVerse(surah, verse).catch(() => null)));
    return new Map(found.flatMap((verse, i) => (verse ? [[verseKey(wanted[i].surah, wanted[i].verse), verse] as const] : [])));
};

interface HutbeScreenProps {
    navigation: any;
    /** The newest sermon without it */
    sermonId?: string;
}

/** A Friday sermon to read and listen to; one whose text could not be read offers its PDF instead. */
export const HutbeScreen: React.FC<HutbeScreenProps> = ({ navigation, sermonId }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { settings, updateSettings } = useSettings();
    const { isDataAvailable } = useDataAvailability();
    const reduceMotion = useReduceMotion();
    const scroll = useScreenScroll();
    const textTop = useRef(0);
    const [state, setState] = useState<State>({ status: 'loading' });
    const [attempt, setAttempt] = useState(0);
    // Null until looked up, so the text doesn't move under the reader when they arrive
    const [verses, setVerses] = useState<Map<string, Verse> | null>(null);
    const [copied, setCopied] = useState(false);

    const sermon = state.status === 'done' ? state.sermon : null;
    const fontSize = settings.mealReaderFontSize;

    useEffect(() => {
        let cancelled = false;
        setState({ status: 'loading' });
        openSermon(sermonId)
            .then(opened => { if (!cancelled) setState(opened ? { status: 'done', ...opened } : { status: 'missing' }); })
            .catch(() => { if (!cancelled) setState({ status: 'error' }); });
        return () => { cancelled = true; };
    }, [sermonId, attempt]);

    useEffect(() => {
        if (!sermon) return;
        if (!isDataAvailable) {
            setVerses(new Map());
            return;
        }
        let cancelled = false;
        void loadSermonVerses(sermon).then(found => { if (!cancelled) setVerses(found); });
        return () => { cancelled = true; };
    }, [sermon, isDataAvailable]);

    useEffect(() => {
        if (!copied) return;
        const timer = setTimeout(() => setCopied(false), COPIED_MS);
        return () => clearTimeout(timer);
    }, [copied]);

    const action = (label: string, Icon: LucideIcon, onPress: () => void, linkProps?: object) => (
        <TouchableOpacity style={styles.action} onPress={onPress} activeOpacity={0.6} accessibilityRole="button" {...linkProps}>
            <Icon size={16} color={theme.iconPrimary} />
            <Text style={styles.actionText}>{label}</Text>
        </TouchableOpacity>
    );

    const renderSermon = ({ entry }: OpenedSermon) => {
        // The sermon is in Turkish in both languages of the app, and so is its date
        const date = fromIsoDate(entry.date)?.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' }) ?? '';
        const basmala = verses?.get(verseKey(BASMALA.surah, BASMALA.verse));
        const message = () => (sermon ? buildSermonText(sermon, date) : `${entry.title}\n${date}\n\n${entry.pdf}`);
        return (
            <>
                <ScrollView
                    ref={scroll.ref}
                    onScroll={scroll.onScroll}
                    onContentSizeChange={scroll.onContentSizeChange}
                    scrollEventThrottle={scroll.scrollEventThrottle}
                    style={common.flex1}
                    contentContainerStyle={styles.content}
                >
                    {basmala && <ArabicText style={styles.basmala}>{getSpacedArabicText(basmala)}</ArabicText>}
                    <Text style={styles.title} accessibilityRole="header">{entry.title}</Text>
                    <Text style={styles.date}>{date}</Text>
                    <View ref={guideTarget('hutbe-actions')} collapsable={false} style={styles.actions}>
                        {/* Phones copy from the share sheet */}
                        {Platform.OS === 'web' && action(t(copied ? 'common.copied' : 'common.copy'), copied ? Check : Copy, () => {
                            copyToClipboard(message());
                            setCopied(true);
                        })}
                        {action(t('common.share'), Share2, () => void ShareService.shareText(entry.title, message()))}
                        {action(t('hutbeScreen.archive'), Library, () => navigation.navigate('HutbeArchive'), screenLinkProps)}
                    </View>
                    {sermon ? (
                        <>
                            <View onLayout={event => { textTop.current = event.nativeEvent.layout.y; }}>
                                <SermonText
                                    sermon={sermon}
                                    verses={verses ?? new Map()}
                                    fontSize={fontSize}
                                    onScrollTo={y => scroll.ref.current?.scrollTo({ y: Math.max(0, textTop.current + y), animated: !reduceMotion })}
                                />
                            </View>
                            <View style={styles.source}>
                                <Text style={[common.smallText, common.textCenter]}>{SERMON_SOURCE_NAME}</Text>
                                <Text
                                    style={styles.pdfLink}
                                    onPress={() => openPdf(entry.pdf)}
                                    accessibilityRole="link"
                                    {...externalLinkProps(entry.pdf)}
                                >
                                    {t('hutbeScreen.originalPdf')}
                                </Text>
                            </View>
                        </>
                    ) : (
                        <View style={styles.pdfOnly}>
                            <AppButton
                                title={t('hutbeScreen.openPdf')}
                                onPress={() => openPdf(entry.pdf)}
                                linkProps={externalLinkProps(entry.pdf)}
                            />
                            <Text style={common.smallText}>{SERMON_SOURCE_NAME}</Text>
                        </View>
                    )}
                </ScrollView>
                {entry.audio !== '' && <SermonAudio id={entry.id} title={entry.title} url={entry.audio} />}
            </>
        );
    };

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.hutbe')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
                fontSizeToggle={sermon && (
                    <FontSizeToggle
                        onDecrease={() => updateSettings({ mealReaderFontSize: Math.max(READING_FONT_SIZE.min, fontSize - READING_FONT_SIZE.step) })}
                        onIncrease={() => updateSettings({ mealReaderFontSize: Math.min(READING_FONT_SIZE.max, fontSize + READING_FONT_SIZE.step) })}
                        disabledDecrease={fontSize <= READING_FONT_SIZE.min}
                        disabledIncrease={fontSize >= READING_FONT_SIZE.max}
                        labels={{
                            decrease: t('quranPageScreen.decreaseFontSize'),
                            increase: t('quranPageScreen.increaseFontSize'),
                        }}
                    />
                )}
            />
            {(state.status === 'loading' || (sermon && !verses)) && <LoadingView />}
            {state.status === 'missing' && <ErrorView text={t('hutbeScreen.missing')} />}
            {state.status === 'error' && (
                <ErrorView text={t('hutbeScreen.loadError')} retryText={t('hutbeScreen.retry')} onRetry={() => setAttempt(n => n + 1)} />
            )}
            {state.status === 'done' && (!sermon || verses) && renderSermon(state)}
        </SafeAreaView>
    );
};

/** The Diyanet's recording at the foot of the page, within reach while the text scrolls. It and a recitation never play together. */
const SermonAudio: React.FC<{ id: string; title: string; url: string }> = ({ id, title, url }) => {
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { audioState, pause: pauseRecitation } = useGlobalAudio();
    const [rate, setRate] = useState(1);

    const player = useDhikrAudio(url, rate, seconds => leftAt.set(id, seconds), () => {
        leftAt.delete(id);
        void player.pause();
        void player.seek(0);
    }, { title, artist: SERMON_SOURCE_NAME });
    const { state, play, pause } = player;

    const recitationOn = audioState.isPlaying || audioState.isLoading;
    // The recitation takes a moment to stop after this one starts, so only one that begins later interrupts
    const wasRecitationOn = useRef(recitationOn);
    useEffect(() => {
        if (recitationOn && !wasRecitationOn.current) void pause();
        wasRecitationOn.current = recitationOn;
    }, [recitationOn, pause]);

    const toggle = () => {
        if (state.isPlaying) {
            void pause();
            return;
        }
        if (recitationOn) void pauseRecitation();
        void play(state.duration > 0 ? undefined : leftAt.get(id));
    };

    const seek = (seconds: number) => {
        leftAt.set(id, seconds);
        void player.seek(seconds);
    };

    return (
        <View ref={guideTarget('hutbe-audio')} collapsable={false} style={styles.audio}>
            <DhikrAudioBar title={t('hutbeScreen.listen')} state={state} rate={rate} onToggle={toggle} onSeek={seek} onRateChange={setRate} />
        </View>
    );
};

const COLUMN_WIDTH = 672;

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    content: {
        width: '100%',
        maxWidth: COLUMN_WIDTH,
        alignSelf: 'center',
        paddingHorizontal: SPACING.lg,
        paddingTop: SPACING.lg,
        paddingBottom: SPACING.xl,
    },
    basmala: {
        fontSize: FONT_SIZES.arabic,
        lineHeight: FONT_SIZES.arabic * 1.9,
        textAlign: 'center',
        writingDirection: 'rtl',
        color: theme.accent,
        marginBottom: SPACING.md,
    },
    title: {
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: FONT_SIZES.xlarge + 4,
        lineHeight: (FONT_SIZES.xlarge + 4) * 1.3,
        textAlign: 'center',
        color: theme.text,
    },
    date: {
        ...common.subtitle,
        textAlign: 'center',
        marginTop: SPACING.xs,
    },
    actions: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        columnGap: SPACING.lg,
        marginTop: SPACING.sm,
    },
    action: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        minHeight: 44,
    },
    actionText: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        color: theme.iconPrimary,
    },
    source: {
        alignItems: 'center',
        marginTop: SPACING.xl,
    },
    pdfLink: {
        paddingVertical: SPACING.md,
        paddingHorizontal: SPACING.md,
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        color: theme.iconPrimary,
    },
    pdfOnly: {
        alignItems: 'center',
        gap: SPACING.lg,
        marginTop: SPACING.xl,
    },
    audio: {
        width: '100%',
        maxWidth: COLUMN_WIDTH,
        alignSelf: 'center',
        paddingHorizontal: SPACING.md,
        paddingVertical: SPACING.sm,
    },
});
