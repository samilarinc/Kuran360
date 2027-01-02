import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Download, RefreshCw, Trash2, X } from 'lucide-react-native';
import { ProgressBar } from '@/components/ProgressBar';
import { RowIconButton } from '@/components/RowIconButton';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { SPACING, Theme } from '@/theme';

interface DownloadItemProps {
    title: string;
    description?: string;
    /** Size of the download, shown before the button */
    sizeMb?: number;
    downloaded: boolean;
    /** A line under the name when there's something to say, e.g. "Up to date, version 3.3" */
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
    /** The row itself starts the download too: where downloading is all there is to do */
    wholeRow?: boolean;
    isLast?: boolean;
}

/**
 * One downloadable thing on the data management screen: its name (over a status line or the progress while
 * downloading), its size, and one icon button at the end to download, update, delete or cancel.
 */
export const DownloadItem: React.FC<DownloadItemProps> = ({
    title,
    description,
    sizeMb,
    downloaded,
    status,
    progress,
    error,
    busy,
    onDownload,
    onCancel,
    onDelete,
    onUpdate,
    wholeRow,
    isLast,
}) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const downloading = progress !== null && progress !== undefined;

    // The size sits by the button: what downloading takes or deleting frees
    const showSize = !downloading && sizeMb !== undefined;

    let action: React.ReactNode = null;
    if (downloading) {
        if (onCancel) action = <RowIconButton icon={X} onPress={onCancel} accessibilityLabel={t('dataManagement.cancel')} />;
    } else if (downloaded) {
        action = onUpdate ? (
            <RowIconButton icon={RefreshCw} onPress={onUpdate} disabled={busy} accessibilityLabel={t('dataManagement.update')} />
        ) : onDelete ? (
            <RowIconButton icon={Trash2} color={theme.error} onPress={onDelete} disabled={busy} accessibilityLabel={t('dataManagement.delete')} />
        ) : null;
    } else {
        action = <RowIconButton icon={Download} onPress={onDownload} disabled={busy} accessibilityLabel={t('dataManagement.download')} />;
    }

    const startsByRow = wholeRow && !downloaded && !downloading && !busy;
    const Row = startsByRow ? TouchableOpacity : View;

    return (
        // The button is the one screen readers get
        <Row style={[styles.item, !isLast && styles.divider]} {...(startsByRow && { onPress: onDownload, accessible: false })}>
            <View style={common.flex1}>
                <Text style={styles.title}>{title}</Text>
                {!!description && <Text style={styles.description}>{description}</Text>}
                {downloading ? (
                    <View style={styles.progress}>
                        <ProgressBar progress={progress} style={common.flex1} />
                        <Text style={styles.percent}>%{progress}</Text>
                    </View>
                ) : (
                    !!status && <Text style={styles.meta}>{status}</Text>
                )}
                {!!error && <Text style={[styles.meta, styles.error]}>{t('dataManagement.error', { message: error })}</Text>}
            </View>
            {showSize && <Text style={styles.size}>{t('dataManagement.size', { size: sizeMb })}</Text>}
            {action ?? (!downloading && <View style={styles.actionSpace} />)}
        </Row>
    );
};

// RowIconButton's width plus its left margin
export const ACTION_WIDTH = 30 + SPACING.sm;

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
    size: {
        ...common.smallText,
        color: theme.secondary,
        fontVariant: ['tabular-nums'],
        marginLeft: SPACING.sm,
    },
    // Keeps the size lined up with the rows that have a button
    actionSpace: {
        width: ACTION_WIDTH,
    },
    progress: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        marginTop: SPACING.xs,
    },
    // As wide as %100, so the bar keeps its length
    percent: {
        ...common.smallText,
        color: theme.secondary,
        fontVariant: ['tabular-nums'],
        minWidth: 36,
        textAlign: 'right',
    },
    error: {
        color: theme.error,
    },
});
