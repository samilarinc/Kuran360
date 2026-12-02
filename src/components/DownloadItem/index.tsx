import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Download, RefreshCw, Trash2, X } from 'lucide-react-native';
import { ProgressBar } from '@/components/ProgressBar';
import { RowIconButton } from '@/components/RowIconButton';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { SPACING, Theme } from '@/theme';

interface DownloadItemProps {
    title: string;
    description?: string;
    /** Size of the download, shown before the status */
    sizeMb?: number;
    downloaded: boolean;
    /** Why it can't be downloaded here (e.g. no WebGPU); a downloaded item can still be deleted */
    unavailableReason?: string | null;
    /** Overrides the status, e.g. "up to date (version 3.3)" */
    status?: string;
    /** 0–100 while downloading */
    progress?: number | null;
    error?: string | null;
    /** Another download is running: this one can't start */
    busy?: boolean;
    onDownload: () => void;
    onCancel?: () => void;
    /** Omitted for data the app can't do without */
    onDelete?: () => void;
    /** Offered on a downloaded item that has a newer version */
    onUpdate?: () => void;
    isLast?: boolean;
}

/**
 * One downloadable thing on the data management screen: its name over its size and status (or the progress while
 * downloading), and one icon button at the end to download, update, delete or cancel.
 */
export const DownloadItem: React.FC<DownloadItemProps> = ({
    title,
    description,
    sizeMb,
    downloaded,
    unavailableReason,
    status,
    progress,
    error,
    busy,
    onDownload,
    onCancel,
    onDelete,
    onUpdate,
    isLast,
}) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const downloading = progress !== null && progress !== undefined;

    const statusText = downloaded
        ? status ?? unavailableReason ?? t('dataManagement.downloaded')
        : unavailableReason ?? status ?? t('dataManagement.notDownloaded');
    const meta = unavailableReason && !downloaded
        ? unavailableReason
        : sizeMb !== undefined ? t('dataManagement.meta', { size: sizeMb, status: statusText }) : statusText;

    let action: React.ReactNode = null;
    if (downloading) {
        if (onCancel) action = <RowIconButton icon={X} onPress={onCancel} accessibilityLabel={t('dataManagement.cancel')} />;
    } else if (downloaded) {
        action = onUpdate ? (
            <RowIconButton icon={RefreshCw} onPress={onUpdate} disabled={busy} accessibilityLabel={t('dataManagement.update')} />
        ) : onDelete ? (
            <RowIconButton icon={Trash2} color={theme.error} onPress={onDelete} disabled={busy} accessibilityLabel={t('dataManagement.delete')} />
        ) : null;
    } else if (!unavailableReason) {
        action = <RowIconButton icon={Download} onPress={onDownload} disabled={busy} accessibilityLabel={t('dataManagement.download')} />;
    }

    return (
        <View style={[styles.item, !isLast && styles.divider]}>
            <View style={common.flex1}>
                <Text style={styles.title}>{title}</Text>
                {!!description && <Text style={styles.description}>{description}</Text>}
                {downloading ? (
                    <View style={styles.progress}>
                        <ProgressBar progress={progress} style={common.flex1} />
                        <Text style={styles.meta}>%{progress}</Text>
                    </View>
                ) : (
                    <Text style={[styles.meta, downloaded && styles.metaDownloaded]}>{meta}</Text>
                )}
                {!!error && <Text style={[styles.meta, styles.error]}>{t('dataManagement.error', { message: error })}</Text>}
            </View>
            {action}
        </View>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    item: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: SPACING.md,
        paddingVertical: SPACING.sm + SPACING.xs,
    },
    divider: {
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: theme.border,
    },
    title: {
        ...common.text,
        fontWeight: '500',
    },
    description: {
        ...common.smallText,
        color: theme.secondary,
        lineHeight: 18,
        marginTop: 2,
    },
    meta: {
        ...common.smallText,
        color: theme.secondary,
        marginTop: 2,
    },
    metaDownloaded: {
        color: theme.success,
    },
    progress: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        marginTop: SPACING.xs,
    },
    error: {
        color: theme.error,
    },
});
