import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, Modal, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SPACING } from '@/theme';
import { useTranslation } from 'react-i18next';
import { CircleDot, SkipForward, Repeat, Repeat1, ListEnd, Play, Pause, Square, LocateFixed, LocateOff, Captions, CaptionsOff, X, type LucideIcon } from 'lucide-react-native';
import { useSubtitleWindow } from '@/hooks/useSubtitleWindow';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { useRepeatSheet } from '@/contexts/RepeatSheetContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { getSurahNameByNumber } from '@/utils/surahName';
import { AppSettings } from '@/types';
import { isSingleListen } from '@/utils/repeatSequence';
import { formatRepeatStatus } from '../RepeatSheet/format';
import { createStyles } from './index.styles';

type PlayMode = 'singleVerse' | AppSettings['audioPlayMode'];

// Tapping the mode button cycles through these in order. 'singleVerse' is autoplay off;
// it also sets stopAtEnd because the player applies the end-of-surah mode even without autoplay.
const PLAY_MODES: { key: PlayMode; Icon: LucideIcon; settings: Partial<AppSettings> }[] = [
    { key: 'singleVerse', Icon: CircleDot, settings: { autoplayEnabled: false, audioPlayMode: 'stopAtEnd' } },
    { key: 'nextSurah', Icon: SkipForward, settings: { autoplayEnabled: true, audioPlayMode: 'nextSurah' } },
    { key: 'loopSurah', Icon: Repeat, settings: { autoplayEnabled: true, audioPlayMode: 'loopSurah' } },
    { key: 'stopAtEnd', Icon: ListEnd, settings: { autoplayEnabled: true, audioPlayMode: 'stopAtEnd' } },
    { key: 'loopVerse', Icon: Repeat1, settings: { autoplayEnabled: true, audioPlayMode: 'loopVerse' } },
];

// While a page is read from continuous page audio the same button cycles these instead (settings.pagePlayMode)
const PAGE_PLAY_MODES: { key: AppSettings['pagePlayMode']; Icon: LucideIcon }[] = [
    { key: 'stopAtPage', Icon: CircleDot },
    { key: 'stopAtSurah', Icon: ListEnd },
    { key: 'continue', Icon: SkipForward },
    { key: 'loopPage', Icon: Repeat1 },
];

// loopVerse repeats regardless of autoplay, so autoplay off only means 'singleVerse' for the other modes
const getPlayMode = ({ autoplayEnabled, audioPlayMode }: AppSettings): PlayMode =>
    !autoplayEnabled && audioPlayMode !== 'loopVerse' ? 'singleVerse' : audioPlayMode;

// Chosen from a sheet: seven rates are too many to cycle through with taps
const PLAYBACK_RATES = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0];
const HINT_DURATION_MS = 2000;
const ICON_SIZE = 18;
// Below this window width the controls move under the title: beside them it keeps only a few dozen px
const TWO_ROW_BREAKPOINT = 360;

export const GlobalAudioBar: React.FC = () => {
    const { audioState, togglePlayPause, stop, skip, changePlaybackRate, repeatSession, cancelRepeat } = useGlobalAudio();
    const { openRepeatSheet } = useRepeatSheet();
    const { settings, updateSettings } = useSettings();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { t } = useTranslation();
    const { goToSurahVerse, currentEntry } = useNavigationHelpers();

    // Short explanation shown in place of the verse info after tapping an icon-only button
    const [hint, setHint] = useState<string | null>(null);
    const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const showHint = useCallback((text: string) => {
        if (hintTimer.current) clearTimeout(hintTimer.current);
        setHint(text);
        hintTimer.current = setTimeout(() => setHint(null), HINT_DURATION_MS);
    }, []);
    useEffect(() => () => {
        if (hintTimer.current) clearTimeout(hintTimer.current);
    }, []);

    // A page being read follows the page modes, verse by verse playback the verse modes
    const readingPage = !!audioState.page;
    const currentModeIndex = readingPage
        ? Math.max(0, PAGE_PLAY_MODES.findIndex(m => m.key === settings.pagePlayMode))
        : Math.max(0, PLAY_MODES.findIndex(m => m.key === getPlayMode(settings)));
    const currentMode = readingPage
        ? { Icon: PAGE_PLAY_MODES[currentModeIndex].Icon, label: t(`audioBar.pageModes.${PAGE_PLAY_MODES[currentModeIndex].key}`) }
        : { Icon: PLAY_MODES[currentModeIndex].Icon, label: t(`audioBar.modes.${PLAY_MODES[currentModeIndex].key}`) };

    const handleCyclePlayMode = useCallback(() => {
        if (readingPage) {
            const next = PAGE_PLAY_MODES[(currentModeIndex + 1) % PAGE_PLAY_MODES.length];
            updateSettings({ pagePlayMode: next.key });
            showHint(t(`audioBar.pageModes.${next.key}`));
            return;
        }
        const next = PLAY_MODES[(currentModeIndex + 1) % PLAY_MODES.length];
        updateSettings(next.settings);
        showHint(t(`audioBar.modes.${next.key}`));
    }, [readingPage, currentModeIndex, updateSettings, showHint, t]);

    const [rateSheetVisible, setRateSheetVisible] = useState(false);
    const insets = useSafeAreaInsets();
    const twoRows = useWindowDimensions().width < TWO_ROW_BREAKPOINT;
    const handlePlaybackRateChange = useCallback(async (rate: number) => {
        setRateSheetVisible(false);
        updateSettings({ playbackRate: rate });
        await changePlaybackRate(rate);
    }, [updateSettings, changePlaybackRate]);

    const handleTrackingToggle = useCallback(async () => {
        const enabled = !settings.audioTrackingEnabled;
        updateSettings({ audioTrackingEnabled: enabled });
        showHint(t(enabled ? 'audioBar.trackingOn' : 'audioBar.trackingOff'));
        // When enabling tracking, jump to the currently playing verse. The page view stays and turns to the page
        // being read itself.
        if (enabled && audioState.currentVerse && (currentEntry as { screen?: string }).screen !== 'QuranPage') {
            await goToSurahVerse(audioState.currentVerse.surahNumber, audioState.currentVerse.number - 1);
        }
    }, [settings.audioTrackingEnabled, updateSettings, showHint, t, audioState.currentVerse, goToSurahVerse, currentEntry]);

    const verse = audioState.currentVerse;
    const handleGoToVerse = useCallback(() => {
        if (verse) goToSurahVerse(verse.surahNumber, verse.number - 1);
    }, [verse, goToSurahVerse]);
    // A whole-page recording names its page, and the verse being read once that is known
    const page = audioState.page;
    const title = useMemo(() => {
        if (!verse) return '';
        const verseTitle = `${getSurahNameByNumber(t, verse.surahNumber)} · ${t('audioBar.verse', { number: verse.number })}`;
        if (!page) return verseTitle;
        const pageTitle = t('audioBar.page', { number: page.number });
        return page.verseKnown ? `${pageTitle} · ${verseTitle}` : pageTitle;
    }, [verse, page, t]);
    const translation = verse ? verse.allTranslations?.[settings.favoriteTranslation] || verse.translation || '' : '';
    const subtitles = useSubtitleWindow({
        verse, title, translation, theme,
        // Loading the next verse counts as playing, so the window's play/pause doesn't flicker between verses
        isPlaying: audioState.isPlaying || audioState.isLoading,
        autoOpen: settings.autoPipEnabled,
        onPlayPause: togglePlayPause,
        onStop: stop,
        onSkip: skip,
    });
    const handleSubtitlesToggle = useCallback(() => {
        if (!subtitles.isOpen) showHint(t('audioBar.subtitlesOn'));
        subtitles.toggle();
    }, [subtitles, showHint, t]);

    if (!verse) {
        return null;
    }

    // A one-off listen (memorization screen) runs as a repeat session too, but has nothing to show
    const repeatStatus = repeatSession && !isSingleListen(repeatSession.plan) ? formatRepeatStatus(t, repeatSession) : null;

    const status = audioState.isLoading
        ? t('audioBar.loading')
        : audioState.loadError
            ? t('audioBar.loadError')
            : t(audioState.isPlaying ? 'audioBar.playing' : 'audioBar.paused');
    const ModeIcon = currentMode.Icon;
    const TrackingIcon = settings.audioTrackingEnabled ? LocateFixed : LocateOff;
    const SubtitlesIcon = subtitles.isOpen ? Captions : CaptionsOff;

    return (
        <View style={styles.container}>
            {repeatSession && repeatStatus && (
                <View style={styles.repeatStrip}>
                    <TouchableOpacity
                        style={styles.repeatInfo}
                        onPress={() => openRepeatSheet(repeatSession.surah, repeatSession.position.verse)}
                        accessibilityRole="button"
                        accessibilityLabel={`${repeatStatus}. ${t('repeat.edit')}`}
                    >
                        <Repeat size={14} color={theme.featuredIcon} />
                        <Text style={styles.repeatText} numberOfLines={1}>{repeatStatus}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.repeatClose} onPress={cancelRepeat} accessibilityRole="button" accessibilityLabel={t('repeat.stopSession')}>
                        <X size={16} color={theme.headerText} />
                    </TouchableOpacity>
                </View>
            )}
            <View style={[styles.audioBar, twoRows && styles.audioBarTwoRows]}>
                <TouchableOpacity
                    style={[styles.info, twoRows && styles.infoTwoRows]}
                    onPress={handleGoToVerse}
                    accessibilityRole="button"
                    accessibilityLabel={t('audioBar.goToVerse', { title })}
                >
                    {hint ? (
                        <Text style={styles.hint} numberOfLines={2}>{hint}</Text>
                    ) : (
                        <>
                            <Text style={styles.title} numberOfLines={1}>{title}</Text>
                            <Text style={styles.status} numberOfLines={1}>{status}</Text>
                        </>
                    )}
                </TouchableOpacity>

                <View style={[styles.controls, twoRows && styles.controlsTwoRows]}>
                    <TouchableOpacity
                        style={styles.iconButton}
                        onPress={handleCyclePlayMode}
                        // Long press: repeat settings for the playing verse
                        onLongPress={() => openRepeatSheet(verse.surahNumber, verse.number)}
                        accessibilityRole="button"
                        accessibilityLabel={`${t(readingPage ? 'audioBar.pageModeLabel' : 'audioBar.modeLabel')}: ${currentMode.label}`}
                        accessibilityHint={t('repeat.longPressHint')}
                    >
                        <ModeIcon size={ICON_SIZE} color={theme.headerText} />
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={styles.iconButton}
                        onPress={handleTrackingToggle}
                        accessibilityRole="switch"
                        accessibilityState={{ checked: settings.audioTrackingEnabled }}
                        accessibilityLabel={t('audioBar.tracking')}
                    >
                        <TrackingIcon
                            size={ICON_SIZE}
                            color={theme.headerText}
                            style={!settings.audioTrackingEnabled && styles.iconOff}
                        />
                    </TouchableOpacity>

                    {subtitles.supported && (
                        <TouchableOpacity
                            style={styles.iconButton}
                            onPress={handleSubtitlesToggle}
                            accessibilityRole="switch"
                            accessibilityState={{ checked: subtitles.isOpen }}
                            accessibilityLabel={t('audioBar.subtitles')}
                        >
                            <SubtitlesIcon
                                size={ICON_SIZE}
                                color={theme.headerText}
                                style={!subtitles.isOpen && styles.iconOff}
                            />
                        </TouchableOpacity>
                    )}

                    <TouchableOpacity
                        style={styles.rateButton}
                        onPress={() => setRateSheetVisible(true)}
                        accessibilityRole="button"
                        accessibilityLabel={t('audioBar.speed', { rate: settings.playbackRate })}
                    >
                        <Text style={styles.rateText}>{settings.playbackRate}x</Text>
                    </TouchableOpacity>

                    <TouchableOpacity style={styles.iconButton} onPress={stop} accessibilityRole="button" accessibilityLabel={t('audioBar.stop')}>
                        <Square size={ICON_SIZE - 2} color={theme.headerText} fill={theme.headerText} />
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={styles.playButton}
                        onPress={togglePlayPause}
                        accessibilityRole="button"
                        accessibilityLabel={t(audioState.isPlaying ? 'audioBar.pause' : 'audioBar.play')}
                    >
                        {audioState.isLoading ? (
                            <ActivityIndicator size="small" color={theme.primary} />
                        ) : audioState.isPlaying ? (
                            <Pause size={20} color={theme.primary} fill={theme.primary} />
                        ) : (
                            <Play size={20} color={theme.primary} fill={theme.primary} />
                        )}
                    </TouchableOpacity>
                </View>

                <Modal visible={rateSheetVisible} animationType="slide" transparent onRequestClose={() => setRateSheetVisible(false)}>
                    <View style={common.sheetOverlay}>
                        <Pressable style={StyleSheet.absoluteFill} onPress={() => setRateSheetVisible(false)} accessibilityLabel={t('audioBar.close')} />
                        <View style={[common.sheetContainer, { paddingBottom: SPACING.lg + insets.bottom }]}>
                            <View style={common.sheetHandle} />
                            <View style={[common.pickerHeader, styles.rateSheetHeader]}>
                                <Text style={common.pickerHeaderTitle}>{t('audioBar.speedTitle')}</Text>
                                <TouchableOpacity onPress={() => setRateSheetVisible(false)} style={common.pickerCloseButton} accessibilityRole="button" accessibilityLabel={t('audioBar.close')}>
                                    <Text style={common.pickerCloseButtonText}>✕</Text>
                                </TouchableOpacity>
                            </View>
                            <View style={styles.rateSheetBody}>
                                <View style={common.segmented} accessibilityRole="radiogroup">
                                    {PLAYBACK_RATES.map(rate => {
                                        const active = rate === settings.playbackRate;
                                        return (
                                            <TouchableOpacity
                                                key={rate}
                                                style={[common.segment, styles.rateSegment, active && common.segmentActive]}
                                                onPress={() => handlePlaybackRateChange(rate)}
                                                accessibilityRole="radio"
                                                accessibilityState={{ selected: active }}
                                            >
                                                <Text style={[common.segmentText, active && common.segmentTextActive]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{rate}x</Text>
                                                {active && <View style={common.segmentGilding} />}
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            </View>
                        </View>
                    </View>
                </Modal>
            </View>
        </View>
    );
};
