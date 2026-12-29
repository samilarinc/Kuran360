import React, { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react-native';
import { ScrollView } from '@/components/Scrollable';
import { useTheme } from '@/contexts/ThemeContext';
import { SPACING } from '@/theme';
import { SlidingModal } from '@/components/SlidingModal';

interface IhramSheetProps {
    title: string;
    visible: boolean;
    onClose: () => void;
    /** Stays in reach under the scrolling content */
    footer?: ReactNode;
    children: ReactNode;
}

export const IhramSheet: React.FC<IhramSheetProps> = ({ title, visible, onClose, footer, children }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const insets = useSafeAreaInsets();

    return (
        <SlidingModal visible={visible} onRequestClose={onClose}>
            <View style={common.sheetOverlay}>
                <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('common.close')} />
                <View style={[common.sheetContainer, { paddingBottom: SPACING.lg + insets.bottom }]}>
                    <View style={common.sheetHandle} />
                    <View style={[common.pickerHeader, styles.header]}>
                        <Text style={[common.pickerHeaderTitle, common.flex1]}>{title}</Text>
                        <TouchableOpacity style={styles.close} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common.close')}>
                            <X size={22} color={theme.textSecondary} />
                        </TouchableOpacity>
                    </View>
                    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>{children}</ScrollView>
                    {footer && <View style={[styles.footer, { borderTopColor: theme.border }]}>{footer}</View>}
                </View>
            </View>
        </SlidingModal>
    );
};

const styles = StyleSheet.create({
    header: { paddingVertical: SPACING.xs },
    close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginRight: -SPACING.sm },
    // Not flex: 1: the sheet is only limited in height, so the content has to give it one
    scroll: { flexGrow: 0, flexShrink: 1 },
    content: { padding: SPACING.md },
    footer: { paddingHorizontal: SPACING.md, paddingTop: SPACING.md, borderTopWidth: StyleSheet.hairlineWidth, gap: SPACING.sm },
});
