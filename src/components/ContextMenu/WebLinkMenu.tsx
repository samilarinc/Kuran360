import React, { useEffect, useState } from 'react';
import { ExternalLink, Link } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { absoluteUrl, copyToClipboard, LinkMenuRequest, onLinkMenu, openInNewTab } from '@/navigation/webLinks';
import { ContextMenu, ContextMenuItem } from './index';

/** Web: the menu a right click on a pressable that opens a screen shows, offering that screen's address */
export const WebLinkMenu: React.FC = () => {
    const { t } = useTranslation();
    const [request, setRequest] = useState<LinkMenuRequest | null>(null);

    useEffect(() => onLinkMenu(setRequest), []);

    const items: ContextMenuItem[] = request ? [
        { key: 'newTab', icon: ExternalLink, label: t('contextMenu.openInNewTab'), onPress: () => openInNewTab(request.url) },
        { key: 'copyLink', icon: Link, label: t('contextMenu.copyLink'), onPress: () => copyToClipboard(absoluteUrl(request.url)) },
    ] : [];

    return <ContextMenu anchor={request} items={items} onClose={() => setRequest(null)} />;
};
