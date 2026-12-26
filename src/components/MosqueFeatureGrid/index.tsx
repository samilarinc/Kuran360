import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Accessibility, Droplets, LucideIcon, SquareParking, Venus } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { MOSQUE_FEATURES, MosqueFeature, mosqueFeatureVerdict, MosqueStats } from '@/services/mosqueReviews';
import { FONT_SIZES, LINE_HEIGHTS, SPACING, Theme } from '@/theme';

/** The features' icons, on the mosque's page and in the list rows */
export const MOSQUE_FEATURE_ICONS: Record<MosqueFeature, LucideIcon> = {
    women: Venus,
    wudu: Droplets,
    parking: SquareParking,
    accessible: Accessibility,
};

/** What a mosque has, by most raters' answers, two by two; a dash where nobody knows */
export const MosqueFeatureGrid: React.FC<{ stats: MosqueStats }> = ({ stats }) => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <View style={[common.groupCard, styles.grid]}>
            {MOSQUE_FEATURES.map((feature, i) => {
                const verdict = mosqueFeatureVerdict(stats, feature);
                const Icon = MOSQUE_FEATURE_ICONS[feature];
                const label = t(`mosqueReviews.features.${feature}`);
                const answer = t(verdict === null ? 'mosqueReviews.unknown' : verdict ? 'mosqueReviews.yes' : 'mosqueReviews.no');
                return (
                    <View
                        key={feature}
                        style={[styles.cell, i % 2 === 1 && styles.right, i > 1 && common.listRowDivider]}
                        accessible
                        accessibilityLabel={`${label}, ${answer}`}
                    >
                        <Icon size={20} color={verdict ? theme.iconPrimary : theme.textSecondary} />
                        <View style={common.flex1}>
                            <Text style={styles.label}>{label}</Text>
                            <Text style={[styles.answer, verdict === true && styles.yes]}>{verdict === null ? '—' : answer}</Text>
                        </View>
                    </View>
                );
            })}
        </View>
    );
};

const createStyles = (theme: Theme) =>
    StyleSheet.create({
        grid: {
            flexDirection: 'row',
            flexWrap: 'wrap',
        },
        cell: {
            width: '50%',
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.sm + 2,
            minHeight: 64,
            paddingHorizontal: SPACING.md,
            paddingVertical: SPACING.sm,
        },
        right: {
            borderLeftWidth: StyleSheet.hairlineWidth,
            borderLeftColor: theme.border,
        },
        label: {
            fontSize: FONT_SIZES.small,
            lineHeight: LINE_HEIGHTS.small,
            color: theme.textSecondary,
        },
        answer: {
            fontSize: FONT_SIZES.medium,
            lineHeight: LINE_HEIGHTS.medium,
            fontWeight: '600',
            color: theme.textSecondary,
        },
        yes: {
            color: theme.text,
        },
    });
