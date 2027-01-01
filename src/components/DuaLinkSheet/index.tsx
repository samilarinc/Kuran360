import React, { useEffect, useState } from 'react';
import { Alert, Platform, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Check, Copy, Share2 } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { PaperSheet } from '@/components/PaperSheet';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { RADIUS, SPACING, Theme, TOUCH } from '@/theme';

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
    const { theme } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);

    const [copied, setCopied] = useState(false);
    useEffect(() => {
        if (visible) setCopied(false);
    }, [visible]);

    const isWeb = Platform.OS === 'web';
    // Desktop browsers mostly have no share sheet: there the button copies
    const canShare = !isWeb || typeof navigator.share === 'function';

    const copyRequestLink = async () => {
        if (!requestLink) return;
        // Safari can refuse the async clipboard API, so the old copy command is the fallback. If both fail the link
        // can be selected by hand.
        if (await copyTextOnWeb(requestLink)) setCopied(true);
        else Alert.alert(t('duaListScreen.shareLinkTitle'), requestLink);
    };

    const shareRequestLink = async () => {
        if (!requestLink) return;
        try {
            if (isWeb) await navigator.share({ url: requestLink });
            else await Share.share({ message: requestLink, title: t('duaListScreen.shareLinkTitle') });
        } catch {
            // Closing the share sheet counts as an error on some platforms: nothing to do
        }
    };

    const CopyIcon = copied ? Check : Copy;
    const copyLabel = t(copied ? 'common.copied' : 'common.copy');

    return (
        <PaperSheet
            visible={visible}
            title={t('duaListScreen.shareLinkTitle')}
            onClose={onClose}
            actions={(
                <>
                    <AppButton title={t('common.close')} onPress={onClose} variant="ghost" style={styles.button} />
                    <AppButton
                        title={canShare ? t('common.share') : copyLabel}
                        onPress={canShare ? shareRequestLink : copyRequestLink}
                        icon={canShare ? <Share2 size={20} color={theme.headerText} /> : <CopyIcon size={20} color={theme.headerText} />}
                        style={styles.button}
                    />
                </>
            )}
        >
            <View style={styles.linkRow}>
                <Text selectable style={styles.linkText}>{requestLink}</Text>
                {isWeb && canShare && (
                    <TouchableOpacity style={styles.copy} onPress={copyRequestLink} accessibilityRole="button" accessibilityLabel={copyLabel}>
                        <CopyIcon size={20} color={theme.accent} />
                    </TouchableOpacity>
                )}
            </View>
        </PaperSheet>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    linkRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        minHeight: TOUCH.min,
        borderBottomWidth: 1,
        borderBottomColor: theme.accent,
    },
    linkText: {
        flex: 1,
        paddingVertical: SPACING.sm,
        fontSize: 14,
        color: theme.text,
    },
    copy: {
        width: TOUCH.min,
        height: TOUCH.min,
        alignItems: 'center',
        justifyContent: 'center',
    },
    button: {
        minHeight: TOUCH.min,
        borderRadius: RADIUS.md,
    },
});
