import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Square, X } from 'lucide-react-native';
import { ScrollView } from '@/components/Scrollable';
import { AppButton } from '@/components/AppButton';
import { RadioListLabel } from '@/components/RadioListRow';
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
    /** The page on screen, named while nothing plays */
    pageNumber: number;
    /** Where the verse repeat starts while nothing plays */
    firstVerse?: { surahNumber: number; number: number };
}

/**
 * Everything the audio bar offers, in a sheet, for the mushaf page view where the bar steps aside: reciter, speed,
 * play mode, verse repeat, the subtitle window (web), and what plays with stop at the foot. The rows are the same
 * whether or not something plays; what needs a recitation is only disabled without one. Verse tracking has no
 * switch here: the page view follows the reading by itself.
 */
export const AudioOptionsSheet: React.FC<AudioOptionsSheetProps> = ({ visible, onClose, pageModes, pageNumber, firstVerse }) => {
    const { audioState, stop, repeatSession, cancelRepeat } = useGlobalAudio();
    const {
        title, subtitles, playMode, pagePlayMode, setPlayMode, setPagePlayMode, setPlaybackRate, goToPlayingVerse,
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
    const status = !verse
        ? t('audioBar.idle')
        : audioState.isLoading
            ? t('audioBar.loading')
            : audioState.loadError
                ? t('audioBar.loadError')
                : t(audioState.isPlaying ? 'audioBar.playing' : 'audioBar.paused');
    // A one-off listen (memorization screen) runs as a repeat session too, but has nothing to show
    const repeatStatus = repeatSession && !isSingleListen(repeatSession.plan) ? formatRepeatStatus(t, repeatSession) : null;

    const modes = pageModes
        ? PAGE_PLAY_MODES.map(({ key }) => ({
            key, label: t(`audioBar.pageEnds.${key}`), selected: key === pagePlayMode, choose: () => setPagePlayMode(key),
        }))
        : PLAY_MODES.map(({ key }) => ({
            key, label: t(`audioBar.verseEnds.${key}`), selected: key === playMode, choose: () => setPlayMode(key),
        }));

    // The other sheets open once this one is gone, never on top of it
    const openReciters = () => {
        onClose();
        setReciterPickerVisible(true);
    };
    const openRepeat = () => {
        const from = verse ?? firstVerse;
        if (!repeatSession && !from) return;
        onClose();
        if (repeatSession) openRepeatSheet(repeatSession.surah, repeatSession.position.verse);
        else if (from) openRepeatSheet(from.surahNumber, from.number);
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
                                <RadioListLabel>{t('audioBar.endTitle')}</RadioListLabel>
                                <View style={styles.inset}>
                                    <View style={common.segmented} accessibilityRole="radiogroup">
                                        {modes.map(({ key, label, selected, choose }) => (
                                            <TouchableOpacity
                                                key={key}
                                                style={[common.segment, styles.modeSegment, selected && common.segmentActive]}
                                                onPress={choose}
                                                accessibilityRole="radio"
                                                accessibilityState={{ selected }}
                                                accessibilityLabel={label}
                                            >
                                                <Text style={[common.segmentText, selected && common.segmentTextActive]} numberOfLines={2}>{label}</Text>
                                                {selected && <View style={common.segmentGilding} />}
                                            </TouchableOpacity>
                                        ))}
                                    </View>
                                </View>
                            </View>

                            <View style={styles.linkRow}>
                                <TouchableOpacity
                                    style={styles.linkMain}
                                    onPress={openRepeat}
                                    accessibilityRole="button"
                                    accessibilityLabel={repeatStatus ? `${repeatStatus}. ${t('repeat.edit')}` : t('repeat.edit')}
                                >
                                    <Text style={styles.linkLabel}>{t('repeat.title')}</Text>
                                    <Text style={styles.linkValue} numberOfLines={1}>{repeatStatus ?? ''}</Text>
                                    {!repeatStatus && <ChevronRight size={18} color={theme.textSecondary} />}
                                </TouchableOpacity>
                                {!!repeatStatus && (
                                    <TouchableOpacity style={styles.repeatClose} onPress={cancelRepeat} accessibilityRole="button" accessibilityLabel={t('repeat.stopSession')}>
                                        <X size={16} color={theme.textSecondary} />
                                    </TouchableOpacity>
                                )}
                            </View>

                            {subtitles.supported && (
                                <SettingItem
                                    title={t('audioBar.subtitles')}
                                    value={subtitles.isOpen}
                                    onValueChange={subtitles.toggle}
                                    disabled={!verse}
                                    theme={theme}
                                />
                            )}
                        </ScrollView>

                        <View style={styles.nowPlaying}>
                            <TouchableOpacity
                                style={styles.nowInfo}
                                onPress={goToVerse}
                                disabled={!verse}
                                accessibilityRole="button"
                                accessibilityLabel={verse ? t('audioBar.goToVerse', { title }) : status}
                            >
                                <Text style={styles.nowTitle} numberOfLines={1}>{verse ? title : t('audioBar.page', { number: pageNumber })}</Text>
                                <Text style={styles.nowStatus} numberOfLines={1}>{status}</Text>
                            </TouchableOpacity>
                            <AppButton
                                title={t('audioBar.stop')}
                                icon={<Square size={14} color={verse ? theme.iconPrimary : theme.textSecondary} fill={verse ? theme.iconPrimary : theme.textSecondary} />}
                                variant="outline"
                                size="small"
                                disabled={!verse}
                                onPress={handleStop}
                            />
                        </View>
                    </View>
                </View>
            </SlidingModal>
            <ReciterPickerModal visible={reciterPickerVisible} onClose={() => setReciterPickerVisible(false)} />
        </>
    );
};
