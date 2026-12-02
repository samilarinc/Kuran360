import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Image, Platform, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getAppIconName, setAlternateAppIcon } from 'expo-alternate-app-icons';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { APP_ICONS } from '@/constants/appIcons';
import { Theme, SPACING } from '@/theme';

const THUMB = 60;

/** The app icon on the home screen: the default one or one of the alternates (Android and iOS). */
export const AppIconSettingsSection: React.FC = () => {
    const { t } = useTranslation();
    const { common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const [current, setCurrent] = useState<string | null>(() => getAppIconName());

    const select = async (name: string | null) => {
        if (name === current) return;
        try {
            await setAlternateAppIcon(name);
            setCurrent(name);
        } catch (error) {
            console.warn('App icon could not be changed', error);
        }
    };

    return (
        <View style={styles.container}>
            <View style={styles.grid}>
                {APP_ICONS.map(icon => {
                    const selected = icon.name === current;
                    return (
                        <TouchableOpacity
                            key={icon.key}
                            style={styles.tile}
                            onPress={() => select(icon.name)}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: selected }}
                            accessibilityLabel={t(`appIcon.icons.${icon.key}`)}
                        >
                            <View style={[styles.frame, selected && styles.frameSelected]}>
                                <Image source={icon.thumb} style={styles.thumb} />
                            </View>
                            <Text style={[common.smallText, styles.name, selected && common.textAccent]} numberOfLines={1}>
                                {t(`appIcon.icons.${icon.key}`)}
                            </Text>
                        </TouchableOpacity>
                    );
                })}
            </View>
            <Text style={common.smallText}>{t(Platform.OS === 'android' ? 'appIcon.noteAndroid' : 'appIcon.noteIos')}</Text>
        </View>
    );
};

const createStyles = (theme: Theme) => StyleSheet.create({
    container: {
        padding: SPACING.md,
        gap: SPACING.md,
    },
    grid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        rowGap: SPACING.md,
    },
    tile: {
        width: '30%',
        alignItems: 'center',
        gap: SPACING.xs,
    },
    // A ring around the selected icon, with a gap so the icon's own edge stays visible
    frame: {
        padding: 3,
        borderRadius: THUMB * 0.24 + 3,
        borderWidth: 2,
        borderColor: 'transparent',
    },
    frameSelected: {
        borderColor: theme.primary,
    },
    thumb: {
        width: THUMB,
        height: THUMB,
        borderRadius: THUMB * 0.24,
    },
    name: {
        textAlign: 'center',
    },
});
