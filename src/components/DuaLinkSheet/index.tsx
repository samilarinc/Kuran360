import React from 'react';
import { Alert, Platform, Pressable, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Copy, Link2, Share2 } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { SlidingModal } from '@/components/SlidingModal';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';

declare const navigator: any;

const copyTextOnWeb = async (text: string): Promise<boolean> => {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        try {
            const area = document.createElement('textarea');
            area.value = text;
            area.setAttribute('readonly', '');
            area.style.position = 'fixed';
            area.style.opacity = '0';
            document.body.appendChild(area);
            area.select();
            area.setSelectionRange(0, text.length);
            const ok = document.execCommand('copy');
            document.body.removeChild(area);
            return ok;
        } catch {
            return false;
        }
    }
};

interface DuaLinkSheetProps {
    visible: boolean;
    requestLink: string | null;
    onClose: () => void;
}

/** Bottom sheet with the link others send their dua requests through */
export const DuaLinkSheet: React.FC<DuaLinkSheetProps> = ({ visible, requestLink, onClose }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const insets = useSafeAreaInsets();

    const copyRequestLink = async () => {
        if (!requestLink) return;
        // Safari can refuse the async clipboard API, so the old copy command is the fallback. If both fail the link
        // is on screen to select by hand.
        if (await copyTextOnWeb(requestLink)) {
            Alert.alert(t('duaListScreen.linkCopiedTitle'), t('duaListScreen.linkCopiedMessage'));
        } else {
            Alert.alert(t('duaListScreen.shareLinkTitle'), requestLink);
        }
    };

    const shareRequestLink = async () => {
        if (!requestLink) return;
        // A browser without a share sheet (desktop) copies instead
        if (Platform.OS === 'web' && typeof navigator.share !== 'function') {
            await copyRequestLink();
            return;
        }
        try {
            if (Platform.OS === 'web') await navigator.share({ url: requestLink });
            else await Share.share({ message: requestLink, title: t('duaListScreen.shareLinkTitle') });
        } catch {
            // Closing the share sheet counts as an error on some platforms: nothing to do
        }
    };

    return (
        <SlidingModal visible={visible} onRequestClose={onClose}>
            <View style={common.sheetOverlay}>
                <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('common.close')} />
                <View style={[common.sheetContainer, { paddingBottom: SPACING.lg + insets.bottom }]}>
                    <View style={common.sheetHandle} />
                    <View style={common.pickerHeader}>
                        <Text style={common.pickerHeaderTitle}>{t('duaListScreen.shareLinkTitle')}</Text>
                        <TouchableOpacity onPress={onClose} style={common.pickerCloseButton} accessibilityLabel={t('common.close')}>
                            <Text style={common.pickerCloseButtonText}>✕</Text>
                        </TouchableOpacity>
                    </View>
                    <View style={styles.body}>
                        <View style={styles.linkBox}>
                            <Link2 size={18} color={theme.primary} />
                            <Text selectable style={styles.linkText}>{requestLink}</Text>
                        </View>
                        <AppButton
                            title={t('common.share')}
                            onPress={shareRequestLink}
                            variant="primary"
                            size="large"
                            icon={<Share2 size={18} color={theme.headerText} />}
                        />
                        {Platform.OS === 'web' && (
                            <AppButton
                                title={t('duaListScreen.copy')}
                                onPress={copyRequestLink}
                                variant="outline"
                                size="large"
                                icon={<Copy size={18} color={theme.primary} />}
                            />
                        )}
                    </View>
                </View>
            </View>
        </SlidingModal>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    body: {
        paddingHorizontal: SPACING.lg,
        paddingTop: SPACING.sm,
        gap: SPACING.md,
    },
    linkBox: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        backgroundColor: theme.background,
        borderWidth: 1,
        borderColor: theme.border,
        borderRadius: RADIUS.md,
        padding: SPACING.md,
    },
    linkText: {
        flex: 1,
        fontSize: FONT_SIZES.small,
        color: theme.text,
    },
});
