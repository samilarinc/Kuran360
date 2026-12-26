import React from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw } from 'lucide-react-native';
import { CollapsibleSettingsSection } from '@/components/CollapsibleSettingsSection';
import { APP_UPDATES_ENABLED, AppUpdateStatus, useAppUpdate } from '@/hooks/useAppUpdate';

const STATUS_KEYS: Record<AppUpdateStatus, string> = {
    idle: 'appUpdate.check',
    checking: 'appUpdate.checking',
    downloading: 'appUpdate.downloading',
    upToDate: 'appUpdate.upToDate',
    storeAvailable: 'appUpdate.storeAvailable',
    error: 'appUpdate.error',
};

/**
 * "Check for updates" in the settings: downloads a newer version and restarts into it, or points to the store when only
 * a new store build would bring it; its title shows how it went
 */
export const AppUpdateSettingsRow: React.FC<{ color: string }> = ({ color }) =>
    APP_UPDATES_ENABLED ? <Row color={color} /> : null;

const Row: React.FC<{ color: string }> = ({ color }) => {
    const { t } = useTranslation();
    const { isUpdatePending, status, checkAndApply } = useAppUpdate();
    const busy = status === 'checking' || status === 'downloading';

    return (
        <CollapsibleSettingsSection
            link
            title={t(isUpdatePending ? 'appUpdate.ready' : STATUS_KEYS[status])}
            icon={RefreshCw}
            color={color}
            onToggle={() => {
                if (!busy) void checkAndApply();
            }}
        />
    );
};
