import React from 'react';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { HomeCardSwitches } from '@/components/HomeCardSwitches';
import { useTheme } from '@/contexts/ThemeContext';
import { SPACING } from '@/theme';
import { SlidingModal } from '@/components/SlidingModal';

interface HomeCardsSheetProps {
    visible: boolean;
    onClose: () => void;
}

/** Which of its optional parts the main menu shows; the same switches are in Settings */
export const HomeCardsSheet: React.FC<HomeCardsSheetProps> = ({ visible, onClose }) => {
    const { common } = useTheme();
    const { t } = useTranslation();
    const insets = useSafeAreaInsets();

    return (
        <SlidingModal visible={visible} onRequestClose={onClose}>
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
                        <HomeCardSwitches />
                    </View>
                </View>
            </View>
        </SlidingModal>
    );
};

const styles = StyleSheet.create({
    body: { padding: SPACING.md },
});
