import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, TextInput, StyleSheet, Alert } from 'react-native';
import { useTranslation } from 'react-i18next';
import { BookOpen, Trash2 } from 'lucide-react-native';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { getJuzStartPage, TOTAL_JUZ, TOTAL_MUSHAF_PAGES } from '@/data/pageMapping';
import { TRANSLATION_FONT_FAMILY, TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';
import {
    deletePersonalHatim, PersonalHatim, personalHatimDeadline, personalHatimForecast, personalHatimNextPage, personalHatimProgress, setPersonalHatimRead,
} from '@/services/personalHatim';
import { screenLinkProps } from '@/navigation/webLinks';

interface PersonalHatimCardProps {
    hatim: PersonalHatim;
    navigation: any;
}

/** First and last page of each juz, so the ribbon is cut where the mushaf is */
let juzSpans: { start: number; end: number }[] | null = null;
const getJuzSpans = () => {
    if (!juzSpans) {
        const starts = Array.from({ length: TOTAL_JUZ }, (_, i) => getJuzStartPage(i + 1));
        juzSpans = starts.map((start, i) => ({ start, end: i + 1 < starts.length ? Math.max(start, starts[i + 1] - 1) : TOTAL_MUSHAF_PAGES }));
    }
    return juzSpans;
};

/** A personal hatim: the pace its deadline asks for, the pages read (editable), and the way back into the mushaf */
export const PersonalHatimCard: React.FC<PersonalHatimCardProps> = ({ hatim, navigation }) => {
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const locale = i18n.language === 'en' ? 'en-US' : 'tr-TR';
    const [readInput, setReadInput] = useState(String(hatim.read));
    useEffect(() => setReadInput(String(hatim.read)), [hatim.read]);

    const deadline = personalHatimDeadline(hatim);
    const progress = personalHatimProgress(hatim);
    const forecast = personalHatimForecast(hatim);
    const done = hatim.read >= TOTAL_MUSHAF_PAGES;

    const commitRead = () => {
        const parsed = Number.parseInt(readInput, 10);
        if (Number.isNaN(parsed)) setReadInput(String(hatim.read));
        else void setPersonalHatimRead(hatim.id, parsed);
    };

    const remove = () => {
        Alert.alert(t('personalHatim.deleteTitle'), hatim.title, [
            { text: t('hatimScreen.cancel'), style: 'cancel' },
            { text: t('personalHatim.delete'), style: 'destructive', onPress: () => deletePersonalHatim(hatim.id) },
        ]);
    };

    return (
        <View style={styles.card}>
            <View style={common.rowBetween}>
                <Text style={styles.title} numberOfLines={1}>{hatim.title}</Text>
                <TouchableOpacity onPress={remove} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('personalHatim.delete')}>
                    <Trash2 size={18} color={theme.featuredMuted} />
                </TouchableOpacity>
            </View>

            {done ? (
                <Text style={styles.pace}>{t('threeMonths.planDone')}</Text>
            ) : progress && deadline ? (
                <View>
                    <Text style={styles.pace}>{t('threeMonths.pitchPages', { count: progress.pagesPerDay })}</Text>
                    <Text style={styles.until}>
                        {t('threeMonths.pitchUntil', { date: deadline.toLocaleDateString(locale, { day: 'numeric', month: 'long' }) })}
                    </Text>
                </View>
            ) : null}

            {/* The mushaf as 30 juz, filled in gold up to the page read; the light tick is where today should end */}
            <View style={styles.ribbon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                {getJuzSpans().map(({ start, end }) => {
                    const len = end - start + 1;
                    const fill = Math.min(1, Math.max(0, (hatim.read - start + 1) / len));
                    return (
                        <View key={start} style={[styles.juz, { flex: len }]}>
                            <View style={[styles.juzFill, { width: `${fill * 100}%` }]} />
                        </View>
                    );
                })}
                {progress && !done && (
                    <View style={[styles.target, { left: `${(progress.targetPage / TOTAL_MUSHAF_PAGES) * 100}%` }]} />
                )}
            </View>

            <View style={[common.rowBetween, common.mtSm]}>
                <View style={styles.readRow}>
                    <TextInput
                        style={styles.readInput}
                        value={readInput}
                        onChangeText={setReadInput}
                        onEndEditing={commitRead}
                        onSubmitEditing={commitRead}
                        onBlur={commitRead}
                        keyboardType="number-pad"
                        maxLength={3}
                        selectTextOnFocus
                        accessibilityLabel={t('personalHatim.pagesRead')}
                    />
                    <Text style={styles.total}>{t('personalHatim.ofPages', { total: TOTAL_MUSHAF_PAGES })}</Text>
                </View>
                {progress && !done && (
                    <Text style={[styles.status, progress.ahead < 0 && styles.behind]}>
                        {progress.ahead > 0
                            ? t('threeMonths.planAhead', { count: progress.ahead })
                            : progress.ahead === 0 ? t('threeMonths.planOnTrack') : t('threeMonths.planBehind', { count: -progress.ahead })}
                    </Text>
                )}
            </View>

            {/* At the pace so far: when the hatim ends, and against the deadline whether that is in time */}
            {forecast && (
                <Text style={[styles.forecast, deadline && forecast > deadline && styles.behind]}>
                    {t('personalHatim.forecast', { date: forecast.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: forecast.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined }) })}
                </Text>
            )}

            {!done && (
                <TouchableOpacity
                    style={[common.button, styles.continue]}
                    onPress={() => navigation.navigate('QuranPage', { pageNumber: personalHatimNextPage(hatim), hatimId: hatim.id })}
                    accessibilityRole="button"
                    {...screenLinkProps}
                >
                    <BookOpen size={16} color={theme.featured} />
                    <Text style={styles.continueText}>{t('threeMonths.planContinue')}</Text>
                </TouchableOpacity>
            )}
        </View>
    );
};

// Ink green like the üç aylar hero: a hatim of one's own, set apart from the shared ones listed below it
const createStyles = (theme: Theme, _common: CommonStyles) => StyleSheet.create({
    card: {
        padding: SPACING.lg,
        marginBottom: SPACING.md,
        borderRadius: RADIUS.lg,
        backgroundColor: theme.featured,
        borderWidth: 1,
        borderColor: theme.featuredBorder,
    },
    title: {
        flex: 1,
        marginRight: SPACING.sm,
        fontFamily: TRANSLATION_FONT_FAMILY,
        fontSize: FONT_SIZES.medium,
        color: theme.featuredMuted,
    },
    pace: {
        marginTop: SPACING.sm,
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: 30,
        lineHeight: 38,
        color: theme.featuredText,
    },
    until: {
        fontSize: FONT_SIZES.small + 1,
        fontWeight: '600',
        color: theme.featuredIcon,
    },
    ribbon: {
        flexDirection: 'row',
        gap: 2,
        height: 8,
        marginTop: SPACING.lg,
    },
    juz: {
        height: '100%',
        borderRadius: 1,
        overflow: 'hidden',
        backgroundColor: theme.featuredMuted + '40',
    },
    juzFill: {
        height: '100%',
        backgroundColor: theme.featuredIcon,
    },
    target: {
        position: 'absolute',
        top: -4,
        width: 2,
        height: 16,
        marginLeft: -1,
        borderRadius: 1,
        backgroundColor: theme.featuredText,
    },
    readRow: {
        flexDirection: 'row',
        alignItems: 'baseline',
    },
    readInput: {
        minWidth: 44,
        paddingVertical: 0,
        paddingHorizontal: SPACING.xs,
        borderBottomWidth: 1,
        borderBottomColor: theme.featuredMuted + '80',
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: FONT_SIZES.large,
        fontVariant: ['tabular-nums'],
        color: theme.featuredText,
        textAlign: 'center',
    },
    total: {
        marginLeft: SPACING.xs,
        fontSize: FONT_SIZES.small,
        color: theme.featuredMuted,
    },
    status: {
        fontSize: FONT_SIZES.small,
        fontWeight: '600',
        color: theme.featuredMuted,
    },
    forecast: {
        marginTop: SPACING.xs,
        fontSize: FONT_SIZES.small,
        color: theme.featuredMuted,
    },
    behind: {
        color: theme.featuredIcon,
    },
    continue: {
        marginTop: SPACING.lg,
        flexDirection: 'row',
        gap: SPACING.sm,
        backgroundColor: theme.featuredIcon,
    },
    continueText: {
        fontWeight: '600',
        color: theme.featured,
    },
});
