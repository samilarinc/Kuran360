import React from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SlidingModal } from '@/components/SlidingModal';
import { TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';

interface PaperSheetProps {
    visible: boolean;
    title: string;
    onClose: () => void;
    /** The buttons at the bottom, the main one last */
    actions: React.ReactNode;
    children: React.ReactNode;
}

/** A small bottom sheet on the page's own paper: the title in the reading serif, a few fields, and the buttons under them */
export const PaperSheet: React.FC<PaperSheetProps> = ({ visible, title, onClose, actions, children }) => {
    const { common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const insets = useSafeAreaInsets();
    return (
        <SlidingModal visible={visible} onRequestClose={onClose}>
            <KeyboardAvoidingView style={common.sheetOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('common.close')} />
                <View style={[common.sheetContainer, styles.sheet, { paddingBottom: SPACING.md + insets.bottom }]}>
                    <Text style={styles.title} accessibilityRole="header">{title}</Text>
                    {children}
                    <View style={styles.actions}>{actions}</View>
                </View>
            </KeyboardAvoidingView>
        </SlidingModal>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    sheet: {
        gap: SPACING.md,
        paddingHorizontal: SPACING.md,
        paddingTop: SPACING.lg,
        borderTopLeftRadius: RADIUS.xl,
        borderTopRightRadius: RADIUS.xl,
        backgroundColor: theme.background,
    },
    title: {
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: FONT_SIZES.large,
        color: theme.iconPrimary,
    },
    actions: {
        flexDirection: 'row',
        justifyContent: 'flex-end',
        gap: SPACING.sm,
    },
});
