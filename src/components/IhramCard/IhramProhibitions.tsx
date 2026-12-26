import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import type { UmrahSchool } from '@/data/umrahGuide';
import { loadUmrahSchool } from '@/services/umrahSchool';
import { FONT_SIZES, SPACING, Theme } from '@/theme';

// "Hac ve Umre ile İlgili Fetvalar" (Din İşleri Yüksek Kurulu, 2025): everyone 45-49, 51, 62, 67; men 31, 40-44; women 21, 40, 41, 43.
// The schools differ on a man covering his face (43).
const GROUPS = ['everyone', 'men', 'women'] as const;

export const IhramProhibitions: React.FC = () => {
    const { common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const [school, setSchool] = useState<UmrahSchool>('hanafi');

    useEffect(() => { void loadUmrahSchool().then(setSchool); }, []);

    return GROUPS.map(group => {
        const key = `umrahProgressScreen.prohibitions.${group}`;
        const items = t(`${key}.items`, { returnObjects: true }) as unknown as string[];
        return (
            <View key={group} style={common.mbMd}>
                <Text style={[common.sectionLabel, common.mbXs]}>{t(`${key}.title`)}</Text>
                {(group === 'men' ? [...items, t(`${key}.${school}`)] : items).map(item => (
                    <View key={item} style={styles.item}>
                        <View style={[common.diamondMark, styles.mark]} />
                        <Text style={styles.text}>{item}</Text>
                    </View>
                ))}
            </View>
        );
    });
};

const createStyles = (theme: Theme) => StyleSheet.create({
    item: {
        flexDirection: 'row',
        gap: SPACING.md,
        paddingVertical: 3,
    },
    mark: {
        width: 8,
        height: 8,
        marginTop: 7,
        marginLeft: 2,
        borderColor: theme.accent,
    },
    text: {
        flex: 1,
        fontSize: FONT_SIZES.medium,
        lineHeight: 22,
        color: theme.text,
    },
});
