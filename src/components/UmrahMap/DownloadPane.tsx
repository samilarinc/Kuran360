import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Download } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { CommonStyles, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { DOWNLOAD_KEYS, useDownload } from '@/services/downloads';
import { installMap, MAP_REGIONS, MapPack, MapRegionId, packBytes, STORAGE_FULL } from '@/services/mapPacks';
import { FONT_SIZES, LINE_HEIGHTS, SPACING, Theme } from '@/theme';

/** A city whose map is not on the device yet */
export const DownloadPane: React.FC<{ region: MapRegionId; offered?: MapPack }> = ({ region, offered }) => {
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const download = useDownload(DOWNLOAD_KEYS.map(region));
    const city = t(`umrahMap.regions.${region}`);
    const megabytes = offered ? packBytes(offered) / 1e6 : MAP_REGIONS.find(({ id }) => id === region)!.sizeMb;
    const size = `${megabytes.toLocaleString(i18n.language, { maximumFractionDigits: 1 })} MB`;

    return (
        <View style={styles.pane}>
            <Text style={styles.city} accessibilityRole="header">{city}</Text>
            <View style={styles.rule} />
            <Text style={styles.reason}>{t('umrahMap.downloadReason')}</Text>
            {download.running ? (
                <>
                    <View
                        style={styles.track}
                        accessibilityRole="progressbar"
                        accessibilityLabel={t('umrahMap.downloading', { percent: download.progress })}
                        accessibilityValue={{ min: 0, max: 100, now: download.progress }}
                    >
                        <View style={[styles.done, { width: `${download.progress}%` }]} />
                    </View>
                    <Text style={common.smallText}>{t('umrahMap.downloading', { percent: download.progress })}</Text>
                    <AppButton title={t('common.cancel')} variant="ghost" onPress={download.cancel} />
                </>
            ) : (
                <AppButton
                    title={t('umrahMap.download', { city, size })}
                    size="large"
                    icon={<Download size={20} color={theme.headerText} />}
                    onPress={() => {
                        void download.start((onProgress, signal) =>
                            installMap(region, fraction => onProgress({ progress: Math.round(fraction * 100) }), signal));
                    }}
                />
            )}
            {!!download.error && (
                <Text style={styles.error} accessibilityLiveRegion="polite">
                    {download.error === STORAGE_FULL ? t('umrahMap.storageFull', { size }) : t('umrahMap.downloadFailed')}
                </Text>
            )}
        </View>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    pane: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        gap: SPACING.md,
        padding: SPACING.xl,
    },
    city: {
        ...common.titleLarge,
        marginBottom: 0,
        textAlign: 'center',
    },
    rule: {
        width: 48,
        height: 2,
        borderRadius: 1,
        backgroundColor: theme.accent,
    },
    reason: {
        maxWidth: 360,
        fontSize: FONT_SIZES.medium,
        lineHeight: LINE_HEIGHTS.medium,
        color: theme.textSecondary,
        textAlign: 'center',
    },
    track: {
        width: '100%',
        maxWidth: 320,
        height: 4,
        borderRadius: 2,
        overflow: 'hidden',
        backgroundColor: theme.border,
    },
    done: {
        height: 4,
        backgroundColor: theme.accent,
    },
    error: {
        maxWidth: 360,
        fontSize: FONT_SIZES.small,
        color: theme.error,
        textAlign: 'center',
    },
});
