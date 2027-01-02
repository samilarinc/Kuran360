import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Check, Copy, Link } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { useTheme } from '@/contexts/ThemeContext';
import { copyToClipboard } from '@/navigation/webLinks';
import { guideTarget } from '@/services/guide';
import { deleteMcpLink, fetchMcpLink, McpLink, renewMcpLink } from '@/services/mcpLink';

interface McpLinkCardProps {
    uid: string;
    /** Loads the link again when it changes */
    refresh: number;
}

/** A tester's personal link that adds Kuran360 to AI apps: made, copied, renewed and deleted here */
export const McpLinkCard: React.FC<McpLinkCardProps> = ({ uid, refresh }) => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    /** undefined until it is known whether there is one */
    const [link, setLink] = useState<McpLink | null>();
    const [copied, setCopied] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        let current = true;
        fetchMcpLink(uid)
            .then(found => {
                if (!current) return;
                setLink(found);
                setError('');
            })
            .catch(e => {
                console.error('Error loading the AI link:', e);
                if (current) setError(t('testing.mcp.loadError'));
            });
        return () => { current = false; };
    }, [uid, refresh, t]);

    const change = async (action: () => Promise<McpLink | void>) => {
        setBusy(true);
        setError('');
        try {
            setLink(await action() ?? null);
            setCopied(false);
        } catch (e) {
            console.error('Error changing the AI link:', e);
            setError(t('testing.mcp.saveError'));
        } finally {
            setBusy(false);
        }
    };

    const renew = () => change(() => renewMcpLink(uid));

    const confirmRenew = () => Alert.alert(t('testing.mcp.renewTitle'), t('testing.mcp.renewConfirm'), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('testing.mcp.renew'), onPress: renew },
    ]);

    const confirmDelete = () => Alert.alert(t('testing.mcp.deleteTitle'), t('testing.mcp.deleteConfirm'), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('common.delete'), style: 'destructive', onPress: () => change(() => deleteMcpLink(uid)) },
    ]);

    const url = link?.url;
    const CopyIcon = copied ? Check : Copy;

    return (
        <View ref={guideTarget('testing-mcp')} collapsable={false} style={common.mbLg}>
            <Text style={common.groupLabel}>{t('testing.mcp.title')}</Text>
            {!!error && <Text style={[common.smallText, common.mbSm, { color: theme.error }]}>{error}</Text>}
            {link === null && <AppButton title={t('testing.mcp.create')} onPress={renew} loading={busy} size="small" />}
            {!!link && (
                <View style={common.groupCard}>
                    {url ? (
                        <TouchableOpacity
                            style={common.listRow}
                            onPress={() => { copyToClipboard(url); setCopied(true); }}
                            accessibilityRole="button"
                            accessibilityLabel={t(copied ? 'common.copied' : 'common.copy')}
                        >
                            <Link size={20} color={theme.iconPrimary} />
                            <Text style={[common.text, common.flex1]} numberOfLines={1} ellipsizeMode="middle">{url.replace('https://', '')}</Text>
                            <CopyIcon size={18} color={copied ? theme.accent : theme.textSecondary} />
                        </TouchableOpacity>
                    ) : (
                        <View style={common.listRow}>
                            <Link size={20} color={theme.textSecondary} />
                            <Text style={[common.text, common.flex1]}>{t('testing.mcp.elsewhere')}</Text>
                        </View>
                    )}
                    <View style={[common.listRow, common.listRowDivider, styles.actions]}>
                        {!!url && <Text style={[common.smallText, common.flex1]} numberOfLines={1}>{t('testing.mcp.personal')}</Text>}
                        <AppButton title={t('testing.mcp.renew')} onPress={confirmRenew} variant="ghost" size="small" disabled={busy} />
                        <AppButton
                            title={t('common.delete')}
                            onPress={confirmDelete}
                            variant="ghost"
                            size="small"
                            disabled={busy}
                            textStyle={!busy && { color: theme.error }}
                        />
                    </View>
                </View>
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    actions: { justifyContent: 'flex-end' },
});
