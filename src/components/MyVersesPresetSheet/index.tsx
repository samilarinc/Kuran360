import React from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check, Plus } from 'lucide-react-native';
import { ScrollView } from '@/components/Scrollable';
import { CommonStyles, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { getRangeLabel, MY_VERSES_PRESETS } from '@/data/myVersesPresets';
import { addMyVerses, removeMyVerses, useMyVerses } from '@/services/myVerses';
import { myVersesId } from '@/services/myVersesMerge';
import { SPACING, Theme } from '@/theme';

interface MyVersesPresetSheetProps {
    visible: boolean;
    onClose: () => void;
}

/** The well-known passages in a bottom sheet; a tap adds one to My Verses or takes it off. */
export const MyVersesPresetSheet: React.FC<MyVersesPresetSheetProps> = ({ visible, onClose }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const insets = useSafeAreaInsets();
    const added = new Set(useMyVerses().map(myVersesId));

    return (
        <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
            <View style={common.sheetOverlay}>
                <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('verseActions.close')} />
                <View style={[common.sheetContainer, { paddingBottom: SPACING.md + insets.bottom }]}>
                    <View style={common.sheetHandle} />
                    <View style={common.pickerHeader}>
                        <Text style={common.pickerHeaderTitle}>{t('myVerses.presetsTitle')}</Text>
                        <TouchableOpacity onPress={onClose} style={common.pickerCloseButton} accessibilityLabel={t('verseActions.close')}>
                            <Text style={common.pickerCloseButtonText}>✕</Text>
                        </TouchableOpacity>
                    </View>
                    <ScrollView showsVerticalScrollIndicator={false}>
                        {MY_VERSES_PRESETS.map(preset => {
                            const isAdded = added.has(myVersesId(preset));
                            return (
                                <TouchableOpacity
                                    key={preset.id}
                                    style={styles.row}
                                    onPress={() => (isAdded ? removeMyVerses(preset) : addMyVerses(preset))}
                                    activeOpacity={0.7}
                                    accessibilityRole="checkbox"
                                    accessibilityState={{ checked: isAdded }}
                                >
                                    <View style={common.flex1}>
                                        <Text style={common.textStrong}>{t(`myVerses.presets.${preset.id}`)}</Text>
                                        <Text style={common.smallText}>{getRangeLabel(t, preset)}</Text>
                                    </View>
                                    {isAdded
                                        ? <Check size={20} color={theme.accent} />
                                        : <Plus size={20} color={theme.iconPrimary} />}
                                </TouchableOpacity>
                            );
                        })}
                    </ScrollView>
                </View>
            </View>
        </Modal>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    row: {
        ...common.row,
        gap: SPACING.md,
        minHeight: 56,
        paddingHorizontal: SPACING.md,
        paddingVertical: SPACING.sm,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: theme.border,
    },
});
