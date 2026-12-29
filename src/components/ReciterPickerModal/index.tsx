import React, { useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ArrowDownToLine, CircleCheck, Volume2 } from 'lucide-react-native';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { RECITER_PREVIEW_VERSE } from '@/constants/reciterPreview';
import { RECITER_SOURCES } from '@/constants/reciters';
import { SPACING, Theme } from '@/theme';
import { ProgressRing } from '@/components/ProgressRing';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { useDownloads } from '@/services/downloads';
import { audioDownloadKey, getDownloadedFiles, loadOfflineAudio, useAudioQueue, useOfflineAudioVersion } from '@/services/offlineAudio';
import { isDownloadableReciter, unitFileIds } from '@/utils/offlineAudioUnits';
import { SlidingModal } from '@/components/SlidingModal';

const MARK_SIZE = 20;

interface ReciterPickerModalProps {
    visible: boolean;
    onClose: () => void;
}

export const ReciterPickerModal: React.FC<ReciterPickerModalProps> = ({ visible, onClose }) => {
    const { settings, updateSettings, availableReciters } = useSettings();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { playPreviewWithReciter } = useGlobalAudio();
    const { t } = useTranslation();
    const { goToOfflineAudio } = useNavigationHelpers();
    const downloads = useDownloads();
    const queue = useAudioQueue();
    useOfflineAudioVersion();
    useEffect(() => { if (visible) void loadOfflineAudio(); }, [visible]);
    const totalFiles = unitFileIds({ kind: 'all' }).length;

    const openOffline = (reciterId: string) => {
        onClose();
        goToOfflineAudio(reciterId);
    };

    /** ⤓ nothing on the device, a ring while downloading or partly downloaded, ✓ the whole reciter */
    const offlineMark = (reciterId: string) => {
        const current = queue.reciterId === reciterId ? queue.current : null;
        const share = getDownloadedFiles(reciterId).size / totalFiles;
        if (share >= 1) return <CircleCheck size={MARK_SIZE - 2} color={theme.primary} />;
        if (current) {
            const progress = downloads.progressOf(audioDownloadKey(reciterId, current)) ?? 0;
            return <ProgressRing progress={current.kind === 'all' ? progress : share * 100} size={MARK_SIZE} strokeWidth={3} />;
        }
        if (share > 0) return <ProgressRing progress={share * 100} size={MARK_SIZE} strokeWidth={3} color={theme.primary} />;
        return <ArrowDownToLine size={MARK_SIZE - 4} color={theme.textSecondary} />;
    };

    const handleSelect = async (reciterId: string) => {
        onClose();
        await updateSettings({ selectedReciter: reciterId });
    };

    const handlePreview = async (reciterId: string) => {
        try {
            await playPreviewWithReciter(RECITER_PREVIEW_VERSE, reciterId);
        } catch (error) {
            console.log('Preview playback failed:', error);
        }
    };

    return (
        <SlidingModal visible={visible} onRequestClose={onClose}>
            <View style={common.pickerOverlay}>
                <SafeAreaView edges={['bottom', 'left', 'right']} style={common.modalContainerCentered}>
                    <View style={common.pickerHeader}>
                        <Text style={common.pickerHeaderTitle}>{t('reciterSelector.title')}</Text>
                        <TouchableOpacity onPress={onClose} style={common.pickerCloseButton}>
                            <Text style={common.pickerCloseButtonText}>✕</Text>
                        </TouchableOpacity>
                    </View>

                    <ScrollView style={common.pickerList} showsVerticalScrollIndicator={false}>
                        {RECITER_SOURCES.map((source, index) => (
                            <React.Fragment key={source}>
                                <Text style={[common.groupLabel, index > 0 && styles.groupLabelSpaced]}>
                                    {t(`reciterSelector.sources.${source}`)}
                                </Text>
                                {availableReciters.filter(reciter => reciter.source === source).map(reciter => {
                                    const isSelected = reciter.id === settings.selectedReciter;
                                    return (
                                        <TouchableOpacity
                                            key={reciter.id}
                                            style={[common.pickerOption, styles.option, common.rowBetween, common.gapSm, isSelected && common.pickerOptionSelected]}
                                            onPress={() => handleSelect(reciter.id)}
                                        >
                                            <Text style={[common.text, common.flex1, isSelected && common.textAccent]}>
                                                {reciter.name}
                                            </Text>
                                            <TouchableOpacity
                                                accessibilityLabel={t('reciterSelector.preview')}
                                                style={styles.previewButton}
                                                onPress={(e) => {
                                                    e.stopPropagation();
                                                    void handlePreview(reciter.id);
                                                }}
                                                activeOpacity={0.6}
                                            >
                                                <Volume2 size={16} color={theme.primary} />
                                            </TouchableOpacity>
                                            {isDownloadableReciter(reciter) && (
                                                <TouchableOpacity
                                                    accessibilityLabel={t('offlineAudio.openOffline', { name: reciter.name })}
                                                    style={styles.offlineButton}
                                                    onPress={(e) => {
                                                        e.stopPropagation();
                                                        openOffline(reciter.id);
                                                    }}
                                                    activeOpacity={0.6}
                                                >
                                                    {offlineMark(reciter.id)}
                                                </TouchableOpacity>
                                            )}
                                            <Text style={[common.textAccent, styles.check]}>{isSelected ? '✓' : ''}</Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </React.Fragment>
                        ))}
                    </ScrollView>
                </SafeAreaView>
            </View>
        </SlidingModal>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    option: {
        paddingVertical: 10,
        marginVertical: 2,
    },
    previewButton: {
        width: 28,
        height: 28,
        borderRadius: 14,
        backgroundColor: theme.primary + '20',
        alignItems: 'center',
        justifyContent: 'center',
    },
    offlineButton: {
        width: 28,
        height: 28,
        alignItems: 'center',
        justifyContent: 'center',
    },
    // Room between one source's reciters and the next source's label
    groupLabelSpaced: {
        marginTop: SPACING.md,
    },
    check: {
        width: SPACING.md,
        textAlign: 'center',
    },
});
