import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { StarRating } from '@/components/StarRating';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { criterionAverage, MOSQUE_STAR_CRITERIA, mosqueOverallAverage, MosqueStarCriterion, MosqueStats } from '@/services/mosqueReviews';
import { FONT_SIZES, LINE_HEIGHTS, RADIUS, SPACING, Theme } from '@/theme';

const TOUCH_MIN = 44;

interface MosqueScoreCardProps {
    stats: MosqueStats;
    locale: string;
    /** The user has rated this mosque: the button changes that rating */
    rated: boolean;
    /** Opens the rating sheet, with the star tapped here already given */
    onRate: (criterion?: MosqueStarCriterion, value?: number) => void;
}

/**
 * A mosque's scores on a green and gilded plate, like a mushaf's cover. Until someone rates the mosque the same
 * plate invites the first rating: its empty stars are buttons that start one.
 */
export const MosqueScoreCard: React.FC<MosqueScoreCardProps> = ({ stats, locale, rated, onRate }) => {
    const { t } = useTranslation();
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const empty = stats.count === 0;
    const overall = mosqueOverallAverage(stats);
    const format = (value: number) => value.toLocaleString(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
    const emptyStar = theme.featuredMuted + '80';

    return (
        <View style={styles.plate}>
            <View style={styles.frame} />
            {empty ? (
                <Text style={styles.title} accessibilityRole="header">{t('mosqueReviews.beFirst')}</Text>
            ) : (
                <View
                    style={styles.summary}
                    accessible
                    accessibilityLabel={`${t('mosqueReviews.ratingValue', { value: format(overall) })}, ${t('mosqueReviews.ratingCount', { count: stats.count })}`}
                >
                    <Text style={styles.score}>{format(overall)}</Text>
                    <View style={styles.summaryText}>
                        <StarRating value={overall} size={20} color={theme.featuredIcon} emptyColor={emptyStar} />
                        <Text style={styles.count}>{t('mosqueReviews.ratingCount', { count: stats.count })}</Text>
                    </View>
                </View>
            )}

            <View style={!empty && styles.criteria}>
                {MOSQUE_STAR_CRITERIA.map(criterion => {
                    const label = t(`mosqueReviews.criteria.${criterion}`);
                    if (empty) {
                        return (
                            <View key={criterion} style={[styles.line, styles.pickLine]}>
                                <Text style={styles.label}>{label}</Text>
                                <View style={styles.pickStars}>
                                    <StarRating
                                        value={0}
                                        onChange={value => onRate(criterion, value)}
                                        size={24}
                                        touchSize={TOUCH_MIN}
                                        color={theme.featuredIcon}
                                        emptyColor={theme.featuredIcon}
                                        accessibilityLabel={label}
                                    />
                                </View>
                            </View>
                        );
                    }
                    const known = stats[`${criterion}Count`] > 0;
                    const average = criterionAverage(stats, criterion);
                    return (
                        <View
                            key={criterion}
                            style={styles.line}
                            accessible
                            accessibilityLabel={`${label}, ${known ? format(average) : t('mosqueReviews.noRatings')}`}
                        >
                            <Text style={styles.label}>{label}</Text>
                            <StarRating value={average} color={theme.featuredIcon} emptyColor={emptyStar} />
                            <Text style={[styles.value, !known && styles.valueUnknown]}>{known ? format(average) : '—'}</Text>
                        </View>
                    );
                })}
            </View>

            <TouchableOpacity style={[styles.button, rated && styles.buttonQuiet]} onPress={() => onRate()} activeOpacity={0.7} accessibilityRole="button">
                <Text style={[styles.buttonText, rated && styles.buttonTextQuiet]}>{t(rated ? 'mosqueReviews.updateRating' : 'mosqueReviews.rate')}</Text>
            </TouchableOpacity>
        </View>
    );
};

const createStyles = (theme: Theme) =>
    StyleSheet.create({
        plate: {
            padding: 18,
            borderRadius: RADIUS.lg,
            borderWidth: 1,
            borderColor: theme.featuredBorder,
            backgroundColor: theme.featured,
        },
        // The thin gilded rule inside a bound cover's edge
        frame: {
            position: 'absolute',
            top: 6,
            left: 6,
            right: 6,
            bottom: 6,
            borderRadius: RADIUS.lg - 6,
            borderWidth: 1,
            borderColor: theme.featuredIcon + '66',
            pointerEvents: 'none',
        },
        title: {
            fontSize: FONT_SIZES.large,
            lineHeight: LINE_HEIGHTS.large,
            fontWeight: '700',
            color: theme.featuredText,
            marginBottom: SPACING.sm,
        },
        summary: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.md,
        },
        score: {
            fontSize: 44,
            lineHeight: 52,
            fontWeight: '700',
            color: theme.featuredText,
            fontVariant: ['tabular-nums'],
        },
        summaryText: {
            gap: SPACING.xs,
        },
        count: {
            fontSize: FONT_SIZES.small,
            lineHeight: LINE_HEIGHTS.small,
            color: theme.featuredMuted,
        },
        criteria: {
            marginTop: SPACING.sm,
        },
        line: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.sm,
            minHeight: 34,
        },
        label: {
            flex: 1,
            minWidth: 78,
            fontSize: 14,
            lineHeight: 20,
            fontWeight: '600',
            color: theme.featuredText,
        },
        // The stars' touch areas already keep clear of the label
        pickLine: {
            gap: 0,
        },
        // The last star, not its touch area, ends on the plate's margin
        pickStars: {
            flexShrink: 1,
            marginRight: -(TOUCH_MIN - 24) / 2,
        },
        value: {
            width: 28,
            textAlign: 'right',
            fontSize: 14,
            fontWeight: '700',
            color: theme.featuredText,
            fontVariant: ['tabular-nums'],
        },
        valueUnknown: {
            color: theme.featuredMuted,
        },
        button: {
            minHeight: 48,
            marginTop: SPACING.md,
            paddingHorizontal: SPACING.md,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: RADIUS.sm,
            borderWidth: 1,
            borderColor: theme.featuredIcon,
            backgroundColor: theme.featuredIcon,
            outlineColor: theme.featuredText,
            outlineOffset: 2,
        },
        buttonQuiet: {
            backgroundColor: 'transparent',
        },
        buttonText: {
            fontSize: FONT_SIZES.medium,
            fontWeight: '700',
            color: theme.featured,
        },
        buttonTextQuiet: {
            color: theme.featuredIcon,
        },
    });
