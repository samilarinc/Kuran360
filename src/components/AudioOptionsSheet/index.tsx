import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Captions, ChevronRight, LocateFixed, Repeat, Square, X } from 'lucide-react-native';
import { ScrollView } from '@/components/Scrollable';
import { AppButton } from '@/components/AppButton';
import { RadioListLabel, RadioListRow } from '@/components/RadioListRow';
import { SettingItem } from '@/components/SettingItem';
import { PlaybackRateSegments } from '@/components/PlaybackRateSegments';
import { ReciterPickerModal } from '@/components/ReciterPickerModal';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { PAGE_PLAY_MODES, PLAY_MODES, useAudioControls } from '@/contexts/AudioControlsContext';
import { useRepeatSheet } from '@/contexts/RepeatSheetContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { isSingleListen } from '@/utils/repeatSequence';
import { formatRepeatStatus } from '../RepeatSheet/format';
import { SPACING } from '@/theme';
import { createStyles } from './index.styles';
import { SlidingModal } from '@/components/SlidingModal';

interface AudioOptionsSheetProps {
    visible: boolean;
    onClose: () => void;
    /** Offer the page reading modes (a page is read from one recording) rather than the verse by verse ones */
    pageModes: boolean;
}

/**
 * Everything the audio bar offers, in a sheet, for the mushaf page view where the bar steps aside: what plays,
 * reciter, speed, play mode, verse repeat, tracking, the subtitle window (web) and stop.
 */
export const AudioOptionsSheet: React.FC<AudioOptionsSheetProps> = ({ visible, onClose, pageModes }) => {
    const { audioState, stop, repeatSession, cancelRepeat } = useGlobalAudio();
    const {
        title, subtitles, playMode, pagePlayMode, setPlayMode, setPagePlayMode, setPlaybackRate, toggleTracking, goToPlayingVerse,
    } = useAudioControls();
    const { openRepeatSheet } = useRepeatSheet();
    const { settings, availableReciters } = useSettings();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { t } = useTranslation();
    const insets = useSafeAreaInsets();
    const [reciterPickerVisible, setReciterPickerVisible] = useState(false);

    const verse = audioState.currentVerse;
    const reciterName = availableReciters.find(r => r.id === settings.selectedReciter)?.name ?? '';
    const status = audioState.isLoading
        ? t('audioBar.loading')
        : audioState.loadError
            ? t('audioBar.loadError')
            : t(audioState.isPlaying ? 'audioBar.playing' : 'audioBar.paused');
    // A one-off listen (memorization screen) runs as a repeat session too, but has nothing to show
    const repeatStatus = repeatSession && !isSingleListen(repeatSession.plan) ? formatRepeatStatus(t, repeatSession) : null;

    // The other sheets open once this one is gone, never on top of it
    const openReciters = () => {
        onClose();
        setReciterPickerVisible(true);
    };
    const openRepeat = () => {
        if (!verse) return;
        onClose();
        if (repeatSession) openRepeatSheet(repeatSession.surah, repeatSession.position.verse);
        else openRepeatSheet(verse.surahNumber, verse.number);
    };
    const goToVerse = () => {
        onClose();
        goToPlayingVerse();
    };
    const handleStop = () => {
        onClose();
        void stop();
    };

    return (
        <>
            <SlidingModal visible={visible} onRequestClose={onClose}>
                <View style={common.sheetOverlay}>
                    <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('audioBar.close')} />
                    <View style={[common.sheetContainer, { paddingBottom: SPACING.md + insets.bottom }]}>
                        <View style={common.sheetHandle} />
                        <View style={[common.pickerHeader, styles.header]}>
                            <Text style={common.pickerHeaderTitle}>{t('audioBar.optionsTitle')}</Text>
                            <TouchableOpacity onPress={onClose} style={common.pickerCloseButton} accessibilityRole="button" accessibilityLabel={t('audioBar.close')}>
                                <Text style={common.pickerCloseButtonText}>✕</Text>
                            </TouchableOpacity>
                        </View>

                        <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
                            {verse && (
                                <View style={styles.nowPlaying}>
                                    <TouchableOpacity
                                        style={styles.nowInfo}
                                        onPress={goToVerse}
                                        accessibilityRole="button"
                                        accessibilityLabel={t('audioBar.goToVerse', { title })}
                                    >
                                        <Text style={styles.nowTitle} numberOfLines={1}>{title}</Text>
                                        <Text style={styles.nowStatus} numberOfLines={1}>{status}</Text>
                                    </TouchableOpacity>
                                    <AppButton
                                        title={t('audioBar.stop')}
                                        icon={<Square size={14} color={theme.iconPrimary} fill={theme.iconPrimary} />}
                                        variant="outline"
                                        size="small"
                                        onPress={handleStop}
                                    />
                                </View>
                            )}

                            <TouchableOpacity style={styles.linkRow} onPress={openReciters} accessibilityRole="button" accessibilityLabel={`${t('audioBar.reciter')}: ${reciterName}`}>
                                <Text style={styles.linkLabel}>{t('audioBar.reciter')}</Text>
                                <Text style={styles.linkValue} numberOfLines={1}>{reciterName}</Text>
                                <ChevronRight size={18} color={theme.textSecondary} />
                            </TouchableOpacity>

                            <View style={styles.section}>
                                <RadioListLabel>{t('audioBar.speedTitle')}</RadioListLabel>
                                <View style={styles.inset}>
                                    <PlaybackRateSegments rate={settings.playbackRate} onSelect={setPlaybackRate} />
                                </View>
                            </View>

                            <View style={styles.section}>
                                <RadioListLabel>{t(pageModes ? 'audioBar.pageModeLabel' : 'audioBar.modeLabel')}</RadioListLabel>
                                {pageModes
                                    ? PAGE_PLAY_MODES.map(mode => (
                                        <RadioListRow
                                            key={mode.key}
                                            title={t(`audioBar.pageModes.${mode.key}`)}
                                            selected={mode.key === pagePlayMode}
                                            onPress={() => setPagePlayMode(mode.key)}
                                        />
                                    ))
                                    : PLAY_MODES.map(mode => (
                                        <RadioListRow
                                            key={mode.key}
                                            title={t(`audioBar.modes.${mode.key}`)}
                                            selected={mode.key === playMode}
                                            onPress={() => setPlayMode(mode.key)}
                                        />
                                    ))}
                            </View>

                            {verse && (
                                <View style={styles.linkRow}>
                                    <TouchableOpacity
                                        style={styles.linkMain}
                                        onPress={openRepeat}
                                        accessibilityRole="button"
                                        accessibilityLabel={repeatStatus ? `${repeatStatus}. ${t('repeat.edit')}` : t('repeat.edit')}
                                    >
                                        <Repeat size={18} color={theme.featuredIcon} />
                                        <Text style={styles.linkLabel}>{t('repeat.title')}</Text>
                                        {!!repeatStatus && <Text style={styles.linkValue} numberOfLines={1}>{repeatStatus}</Text>}
                                        {!repeatStatus && <ChevronRight size={18} color={theme.textSecondary} style={styles.linkChevron} />}
                                    </TouchableOpacity>
                                    {!!repeatStatus && (
                                        <TouchableOpacity style={styles.repeatClose} onPress={cancelRepeat} accessibilityRole="button" accessibilityLabel={t('repeat.stopSession')}>
                                            <X size={16} color={theme.textSecondary} />
                                        </TouchableOpacity>
                                    )}
                                </View>
                            )}

                            <SettingItem
                                title={t('audioBar.tracking')}
                                value={settings.audioTrackingEnabled}
                                onValueChange={() => { void toggleTracking(); }}
                                icon={<LocateFixed size={18} color={theme.iconPrimary} />}
                                theme={theme}
                            />
                            {subtitles.supported && verse && (
                                <SettingItem
                                    title={t('audioBar.subtitles')}
                                    value={subtitles.isOpen}
                                    onValueChange={subtitles.toggle}
                                    icon={<Captions size={18} color={theme.iconPrimary} />}
                                    theme={theme}
                                />
                            )}
                        </ScrollView>
                    </View>
                </View>
            </SlidingModal>
            <ReciterPickerModal visible={reciterPickerVisible} onClose={() => setReciterPickerVisible(false)} />
        </>
    );
};
