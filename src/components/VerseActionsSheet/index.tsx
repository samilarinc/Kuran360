import React from 'react';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { SPACING, Theme } from '@/theme';
import { SlidingModal } from '@/components/SlidingModal';

export interface VerseAction {
    key: string;
    icon: LucideIcon;
    label: string;
    onPress: () => void;
    /** Gilded icon, e.g. the verse already has a note or is inside the running repeat */
    active?: boolean;
    /** The sheet stays, e.g. to show that the text was copied */
    keepsOpen?: boolean;
}

interface VerseActionsSheetProps {
    visible: boolean;
    /** The verse reference, e.g. "Bakara · 255" */
    title: string;
    actions: VerseAction[];
    onClose: () => void;
}

/** The verse's less used actions (note, repeat, all translations) in a bottom sheet, so the verse header keeps four buttons. */
export const VerseActionsSheet: React.FC<VerseActionsSheetProps> = ({ visible, title, actions, onClose }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const insets = useSafeAreaInsets();

    return (
        <SlidingModal visible={visible} onRequestClose={onClose}>
            <View style={common.sheetOverlay}>
                <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('verseActions.close')} />
                <View style={[common.sheetContainer, { paddingBottom: SPACING.md + insets.bottom }]}>
                    <View style={common.sheetHandle} />
                    <View style={common.pickerHeader}>
                        <Text style={common.pickerHeaderTitle} numberOfLines={1}>{title}</Text>
                        <TouchableOpacity onPress={onClose} style={common.pickerCloseButton} accessibilityLabel={t('verseActions.close')}>
                            <Text style={common.pickerCloseButtonText}>✕</Text>
                        </TouchableOpacity>
                    </View>
                    {actions.map(({ key, icon: Icon, label, onPress, active, keepsOpen }) => (
                        <TouchableOpacity
                            key={key}
                            style={styles.row}
                            onPress={() => {
                                if (!keepsOpen) onClose();
                                onPress();
                            }}
                            activeOpacity={0.7}
                            accessibilityRole="button"
                        >
                            <View style={[styles.iconWrap, { backgroundColor: (active ? theme.accent : theme.iconPrimary) + '1A' }]}>
                                <Icon size={17} color={active ? theme.accent : theme.iconPrimary} />
                            </View>
                            <Text style={common.text}>{label}</Text>
                        </TouchableOpacity>
                    ))}
                </View>
            </View>
        </SlidingModal>
    );
};

const createStyles = (theme: Theme, _common: CommonStyles) =>
    StyleSheet.create({
        row: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.sm + SPACING.xs,
            paddingHorizontal: SPACING.md,
            paddingVertical: SPACING.sm + SPACING.xs,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: theme.border + '30',
        },
        iconWrap: {
            width: 30,
            height: 30,
            borderRadius: 8,
            alignItems: 'center',
            justifyContent: 'center',
        },
    });
