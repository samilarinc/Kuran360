import React from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { BookMarked, History, Landmark, Quote, Zap } from 'lucide-react-native';
import { SettingItem } from '@/components/SettingItem';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme } from '@/contexts/ThemeContext';
import { SPACING } from '@/theme';

interface HomeCardsSheetProps {
    visible: boolean;
    onClose: () => void;
}

/** Which of its optional parts the main menu shows; the same switches are in Settings */
export const HomeCardsSheet: React.FC<HomeCardsSheetProps> = ({ visible, onClose }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const insets = useSafeAreaInsets();
    const { settings, updateSettings } = useSettings();

    return (
        <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
            <View style={common.sheetOverlay}>
                <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('shortcuts.close')} />
                <View style={[common.sheetContainer, { paddingBottom: SPACING.lg + insets.bottom }]}>
                    <View style={common.sheetHandle} />
                    <View style={common.pickerHeader}>
                        <Text style={common.pickerHeaderTitle}>{t('mainScreen.customize')}</Text>
                        <TouchableOpacity onPress={onClose} style={common.pickerCloseButton} accessibilityLabel={t('shortcuts.close')}>
                            <Text style={common.pickerCloseButtonText}>✕</Text>
                        </TouchableOpacity>
                    </View>
                    <View style={styles.body}>
                        <SettingItem
                            title={t('hadiths.daily')}
                            value={!settings.hideDailyHadith}
                            onValueChange={value => updateSettings({ hideDailyHadith: !value })}
                            icon={<Quote size={18} color={theme.iconPrimary} />}
                            theme={theme}
                        />
                        <SettingItem
                            title={t('siyer.daily')}
                            value={!settings.hideDailySiyer}
                            onValueChange={value => updateSettings({ hideDailySiyer: !value })}
                            icon={<History size={18} color={theme.iconPrimary} />}
                            theme={theme}
                        />
                        <SettingItem
                            title={t('shortcuts.title')}
                            value={!settings.hideMenuShortcuts}
                            onValueChange={value => updateSettings({ hideMenuShortcuts: !value })}
                            icon={<Zap size={18} color={theme.iconPrimary} />}
                            theme={theme}
                        />
                        <SettingItem
                            title={t('floatingButton.resumeSetting')}
                            value={!settings.hideResumeButton}
                            onValueChange={value => updateSettings({ hideResumeButton: !value })}
                            icon={<BookMarked size={18} color={theme.iconPrimary} />}
                            theme={theme}
                        />
                        <SettingItem
                            title={t('floatingButton.reminderSetting')}
                            value={!settings.hidePrayerReminder}
                            onValueChange={value => updateSettings({ hidePrayerReminder: !value })}
                            icon={<Landmark size={18} color={theme.iconPrimary} />}
                            theme={theme}
                        />
                    </View>
                </View>
            </View>
        </Modal>
    );
};

const styles = StyleSheet.create({
    body: { padding: SPACING.md },
});
