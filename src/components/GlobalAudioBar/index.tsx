import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SPACING } from '@/theme';
import { useTranslation } from 'react-i18next';
import { Repeat, Play, Pause, Square, LocateFixed, LocateOff, Captions, CaptionsOff, X } from 'lucide-react-native';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { PAGE_PLAY_MODES, PLAY_MODES, useAudioControls } from '@/contexts/AudioControlsContext';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { useRepeatSheet } from '@/contexts/RepeatSheetContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { isSingleListen } from '@/utils/repeatSequence';
import { PlaybackRateSegments } from '../PlaybackRateSegments';
import { formatRepeatStatus } from '../RepeatSheet/format';
import { createStyles } from './index.styles';
import { SlidingModal } from '@/components/SlidingModal';

const HINT_DURATION_MS = 2000;
const ICON_SIZE = 18;
// Below this window width the controls move under the title: beside them it keeps only a few dozen px
const TWO_ROW_BREAKPOINT = 360;

export const GlobalAudioBar: React.FC = () => {
    const { audioState, togglePlayPause, stop, repeatSession, cancelRepeat } = useGlobalAudio();
    const {
        title, subtitles, playMode, pagePlayMode, setPlayMode, setPagePlayMode, setPlaybackRate, toggleTracking, goToPlayingVerse,
    } = useAudioControls();
    const { openRepeatSheet } = useRepeatSheet();
    const { settings } = useSettings();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { t } = useTranslation();
    const { currentEntry } = useNavigationHelpers();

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
        ? Math.max(0, PAGE_PLAY_MODES.findIndex(m => m.key === pagePlayMode))
        : Math.max(0, PLAY_MODES.findIndex(m => m.key === playMode));
    const currentMode = readingPage
        ? { Icon: PAGE_PLAY_MODES[currentModeIndex].Icon, label: t(`audioBar.pageModes.${PAGE_PLAY_MODES[currentModeIndex].key}`) }
        : { Icon: PLAY_MODES[currentModeIndex].Icon, label: t(`audioBar.modes.${PLAY_MODES[currentModeIndex].key}`) };

    const handleCyclePlayMode = useCallback(() => {
        if (readingPage) {
            const next = PAGE_PLAY_MODES[(currentModeIndex + 1) % PAGE_PLAY_MODES.length];
            setPagePlayMode(next.key);
            showHint(t(`audioBar.pageModes.${next.key}`));
            return;
        }
        const next = PLAY_MODES[(currentModeIndex + 1) % PLAY_MODES.length];
        setPlayMode(next.key);
        showHint(t(`audioBar.modes.${next.key}`));
    }, [readingPage, currentModeIndex, setPlayMode, setPagePlayMode, showHint, t]);

    const [rateSheetVisible, setRateSheetVisible] = useState(false);
    const insets = useSafeAreaInsets();
    const twoRows = useWindowDimensions().width < TWO_ROW_BREAKPOINT;
    const handlePlaybackRateChange = useCallback(async (rate: number) => {
        setRateSheetVisible(false);
        await setPlaybackRate(rate);
    }, [setPlaybackRate]);

    const handleTrackingToggle = useCallback(async () => {
        const enabled = await toggleTracking();
        showHint(t(enabled ? 'audioBar.trackingOn' : 'audioBar.trackingOff'));
    }, [toggleTracking, showHint, t]);

    const handleSubtitlesToggle = useCallback(() => {
        if (!subtitles.isOpen) showHint(t('audioBar.subtitlesOn'));
        subtitles.toggle();
    }, [subtitles, showHint, t]);

    const verse = audioState.currentVerse;
    // The mushaf page view carries its own audio controls in its foot (MushafPager), so the bar steps aside there
    if (!verse || (currentEntry as { screen?: string }).screen === 'QuranPage') {
        return null;
    }

    // A one-off listen (memorization screen, My Verses) runs as a repeat session too, but has nothing to show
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
            {repeatSession && !!repeatStatus && (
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
                    onPress={goToPlayingVerse}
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

                <SlidingModal visible={rateSheetVisible} onRequestClose={() => setRateSheetVisible(false)}>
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
                                <PlaybackRateSegments rate={settings.playbackRate} onSelect={handlePlaybackRateChange} />
                            </View>
                        </View>
                    </View>
                </SlidingModal>
            </View>
        </View>
    );
};
