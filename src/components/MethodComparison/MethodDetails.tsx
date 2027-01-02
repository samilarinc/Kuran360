import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { AppButton } from '@/components/AppButton';
import { CommonStyles, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { PRAYER_METHODS, PrayerMethodId, PrayerName } from '@/data/prayerMethods';
import { PRAYER_KEYS } from '@/services/prayerTimes';
import { LINE_HEIGHTS, SPACING, Theme } from '@/theme';
import type { MethodProblem } from '@/utils/methodChoice';
import { ComparedMethod, PrayerRule, prayerMargin, prayerRule } from '@/utils/methodComparison';
import type { AsrFactor, PrayerPlace } from '@/utils/prayerCalc';
import { zoneClock } from '@/utils/timeZones';

const ruleText = (t: TFunction, language: string, rule: PrayerRule) => {
    const { kind, ...values } = rule;
    return t(`prayerMethods.rules.${kind}`, 'angle' in values ? { angle: values.angle.toLocaleString(language) } : values);
};

const describe = (t: TFunction, language: string, id: PrayerMethodId, prayer: PrayerName, rule: PrayerRule) => {
    const text = ruleText(t, language, rule);
    if (['notPrinted', 'notToday', 'noShadow'].includes(rule.kind)) return text;
    const margin = prayerMargin(id, prayer);
    if (margin === 'temkin') return t('prayerMethods.rules.withTemkin', { rule: text });
    return margin > 0 ? t('prayerMethods.rules.withMargin', { rule: text, minutes: margin }) : text;
};

interface MethodDetailsProps {
    place: PrayerPlace;
    method: ComparedMethod;
    /** The user's ikindi; null: each method's own */
    asrFactor: AsrFactor | null;
    problem: MethodProblem | null;
    /** Left out for the chosen method and while it isn't known whether this one can be chosen */
    onChoose?: () => void;
}

/** A method's six times of the day with what brings each of them, and where it is used */
export const MethodDetails: React.FC<MethodDetailsProps> = ({ place, method, asrFactor, problem, onChoose }) => {
    const { common } = useTheme();
    const { t, i18n } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { countries, alsoUsedIn } = PRAYER_METHODS[method.id];
    const followers = method.id === 'najaf' ? t('prayerMethods.followers.najaf') : null;
    const names = (codes: string[]) => codes.map(code => t(`prayerMethods.countries.${code}`)).join(', ');

    return (
        <View style={styles.details}>
            {PRAYER_KEYS.map(key => {
                const time = method.times[key];
                return (
                    <View key={key} style={styles.line} accessible>
                        <Text style={styles.prayer}>{t(`prayerTimesScreen.prayers.${key}`)}</Text>
                        <Text style={styles.rule}>{describe(t, i18n.language, method.id, key, prayerRule(place, method, key, asrFactor))}</Text>
                        {time !== null && <Text style={styles.time}>{zoneClock(place.zone, time)}</Text>}
                    </View>
                );
            })}
            <View style={styles.places}>
                {followers && <Text style={styles.rule}><Text style={styles.label}>{t('prayerMethods.usedBy')}:</Text> {followers}</Text>}
                {countries.length > 0 && (
                    <Text style={styles.rule}><Text style={styles.label}>{t('prayerMethods.usedIn')}:</Text> {names(countries)}</Text>
                )}
                {!followers && alsoUsedIn.length > 0 && (
                    <Text style={styles.rule}><Text style={styles.label}>{t('prayerMethods.partlyUsedIn')}:</Text> {names(alsoUsedIn)}</Text>
                )}
                {problem && <Text style={styles.rule}>{t(`prayerMethods.problems.${problem}`)}</Text>}
            </View>
            {onChoose && <AppButton title={t('prayerMethods.use')} variant="outline" size="small" onPress={onChoose} style={common.mtSm} />}
        </View>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    // Set off like an open prayer's settings: a tint and a gilded rule on the left
    details: {
        paddingHorizontal: SPACING.md,
        paddingVertical: SPACING.sm + SPACING.xs,
        backgroundColor: theme.primary + '08',
        borderLeftWidth: 2,
        borderLeftColor: theme.accent,
    },
    line: {
        flexDirection: 'row',
        alignItems: 'baseline',
        gap: SPACING.sm,
        paddingVertical: SPACING.xs,
    },
    prayer: {
        ...common.textStrong,
        fontSize: 14,
        minWidth: 64,
    },
    rule: {
        ...common.smallText,
        flex: 1,
        fontSize: 14,
        lineHeight: LINE_HEIGHTS.small + 2,
    },
    time: {
        ...common.textStrong,
        fontVariant: ['tabular-nums'],
    },
    places: {
        gap: SPACING.xs,
        marginTop: SPACING.sm,
    },
    label: {
        fontWeight: '600',
        color: theme.text,
    },
});
