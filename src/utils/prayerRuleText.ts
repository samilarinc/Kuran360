import type { TFunction } from 'i18next';
import type { PrayerMethodId, PrayerName } from '@/data/prayerMethods';
import { PrayerRule, prayerMargin } from '@/utils/methodComparison';

/** What brings a prayer time, in words: "Güneş batınca" */
export const ruleText = (t: TFunction, language: string, rule: PrayerRule) => {
    const { kind, ...values } = rule;
    return t(`prayerMethods.rules.${kind}`, 'angle' in values ? { angle: values.angle.toLocaleString(language) } : values);
};

/** These say all there is: the margin is not what makes the time */
const WHOLE: PrayerRule['kind'][] = ['notPrinted', 'notToday', 'noShadow', 'shortestDay'];

/** The rule with the method's margin: "Güneş batınca, 7 dk payla" */
export const describeRule = (t: TFunction, language: string, id: PrayerMethodId, prayer: PrayerName, rule: PrayerRule) => {
    const text = ruleText(t, language, rule);
    if (WHOLE.includes(rule.kind)) return text;
    const margin = prayerMargin(id, prayer);
    if (margin === 'temkin') return t('prayerMethods.rules.withTemkin', { rule: text });
    return margin > 0 ? t('prayerMethods.rules.withMargin', { rule: text, minutes: margin }) : text;
};
