import React, { useEffect, useState } from 'react';
import { ExternalLink, EyeOff, Link, Minus, Plus } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useSettings } from '@/contexts/SettingsContext';
import { useShortcutPin, useShortcutTool } from '@/hooks/useShortcutTools';
import { absoluteUrl, copyToClipboard, LinkMenuRequest, onLinkMenu, openInNewTab } from '@/navigation/webLinks';
import { ContextMenu, ContextMenuItem } from './index';

/** Web: the menu a right click on a pressable that opens a screen shows: the element's own action, then that screen's address */
export const WebLinkMenu: React.FC = () => {
    const { t } = useTranslation();
    const { updateSettings } = useSettings();
    const { isPinned, togglePin } = useShortcutPin();
    const shortcutTool = useShortcutTool();
    const [request, setRequest] = useState<LinkMenuRequest | null>(null);

    useEffect(() => onLinkMenu(setRequest), []);

    const own: ContextMenuItem[] = [];
    if (request?.action === 'hide:dailySiyer') {
        own.push({ key: 'hide', icon: EyeOff, label: t('siyer.hideFromMenu'), onPress: () => updateSettings({ hideDailySiyer: true }) });
    } else if (request?.action === 'hide:dailyHadith') {
        own.push({ key: 'hide', icon: EyeOff, label: t('siyer.hideFromMenu'), onPress: () => updateSettings({ hideDailyHadith: true }) });
    } else if (request?.action?.startsWith('pin:')) {
        const id = request.action.slice('pin:'.length);
        const pinned = isPinned(id);
        own.push({
            key: 'pin', icon: pinned ? Minus : Plus, label: t(pinned ? 'shortcuts.unpin' : 'shortcuts.pin'),
            onPress: () => togglePin(id, shortcutTool(id).title),
        });
    }
    const url = request?.url;
    const link: ContextMenuItem[] = url ? [
        { key: 'newTab', icon: ExternalLink, separatorBefore: own.length > 0, label: t('contextMenu.openInNewTab'), onPress: () => openInNewTab(url) },
        { key: 'copyLink', icon: Link, label: t('contextMenu.copyLink'), onPress: () => copyToClipboard(absoluteUrl(url)) },
    ] : [];

    return <ContextMenu anchor={request} items={[...own, ...link]} onClose={() => setRequest(null)} />;
};
