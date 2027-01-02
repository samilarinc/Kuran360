import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { DownloadItem } from '@/components/DownloadItem';
import { CommonStyles, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { DOWNLOAD_KEYS, useDownloads } from '@/services/downloads';
import { installMap, MAP_REGIONS, MapPack, MapRegionId, packBytes, STORAGE_FULL } from '@/services/mapPacks';
import { SPACING } from '@/theme';

interface DownloadPaneProps {
    /** The cities whose maps are not on the device */
    regions: MapRegionId[];
    offered: Partial<Record<MapRegionId, MapPack>>;
    onStart: (region: MapRegionId) => void;
}

/** The maps to download, a row each as on the data management screen */
export const DownloadPane: React.FC<DownloadPaneProps> = ({ regions, offered, onStart }) => {
    const { t } = useTranslation();
    const { common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const downloads = useDownloads();

    return (
        <View style={styles.pane}>
            <View style={common.groupCard}>
                {MAP_REGIONS.filter(({ id }) => regions.includes(id)).map(({ id, sizeMb }, index) => {
                    const key = DOWNLOAD_KEYS.map(id);
                    const pack = offered[id];
                    const size = Math.round(pack ? packBytes(pack) / 1e6 : sizeMb);
                    const error = downloads.errorOf(key);
                    return (
                        <DownloadItem
                            key={id}
                            title={t(`umrahMap.regions.${id}`)}
                            sizeMb={size}
                            downloaded={false}
                            progress={downloads.progressOf(key)}
                            error={error && t(error === STORAGE_FULL ? 'umrahMap.storageFull' : 'umrahMap.downloadFailed', { size: `${size} MB` })}
                            wholeRow
                            onDownload={() => {
                                onStart(id);
                                void downloads.start(key, (onProgress, signal) =>
                                    installMap(id, fraction => onProgress({ progress: Math.round(fraction * 100) }), signal));
                            }}
                            onCancel={() => downloads.cancel(key)}
                            isLast={index === regions.length - 1}
                        />
                    );
                })}
            </View>
            <Text style={styles.reason}>{t('umrahMap.downloadReason')}</Text>
        </View>
    );
};

const createStyles = (_theme: unknown, common: CommonStyles) => StyleSheet.create({
    pane: {
        width: '100%',
        maxWidth: 560,
        alignSelf: 'center',
        padding: SPACING.md,
        gap: SPACING.sm,
    },
    reason: {
        ...common.smallText,
        paddingHorizontal: SPACING.md,
    },
});
