import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Minus, Plus } from 'lucide-react-native';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { AppHeader } from '@/components/AppHeader';
import {
    fetchGoldPrice, FITRE_AMOUNTS, seasonFor, ZAKAT_RATE, ZAKAT_RATE_STEP, zakatFor, ZakatInput,
} from '@/services/threeMonths';
import { getTodayH } from '@/utils/hijriCalendar';
import { TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';

interface ZakatScreenProps {
    navigation: any;
}

type Mode = 'fitre' | 'zakat';

// The numbers typed stay on the device for next time
const STORE_KEY = 'zakat.inputs.v1';

const toNumber = (text: string) => {
    const n = parseFloat(text.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : 0;
};

/** Fitre for the household, and zekat on what is owned against the gold nisab */
export const ZakatScreen: React.FC<ZakatScreenProps> = ({ navigation }) => {
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const locale = i18n.language === 'en' ? 'en-US' : 'tr-TR';
    const money = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 2 }) + ' TL';

    const [mode, setMode] = useState<Mode>('fitre');
    const hijriYear = seasonFor()?.hijriYear ?? getTodayH().y;
    const known = FITRE_AMOUNTS[hijriYear];
    const [people, setPeople] = useState(1);
    const [fields, setFields] = useState<Record<keyof ZakatInput, string>>({ cash: '', goldGrams: '', goldPrice: '', other: '', debts: '' });

    // A fortieth at the least; the giver may raise it
    const [rate, setRate] = useState(ZAKAT_RATE);
    const [goldPrice, setGoldPrice] = useState<number | null | undefined>(undefined);
    useEffect(() => { fetchGoldPrice().then(setGoldPrice); }, []);

    useEffect(() => {
        AsyncStorage.getItem(STORE_KEY).then(raw => {
            if (!raw) return;
            const saved = JSON.parse(raw);
            if (saved.people) setPeople(saved.people);
            if (saved.rate >= ZAKAT_RATE) setRate(saved.rate);
            if (saved.fields) setFields(f => ({ ...f, ...saved.fields }));
        }).catch(() => { });
    }, []);

    useEffect(() => {
        AsyncStorage.setItem(STORE_KEY, JSON.stringify({ people, rate, fields })).catch(() => { });
    }, [people, rate, fields]);

    const fitreTotal = (known ?? 0) * people;
    const zakat = zakatFor({
        cash: toNumber(fields.cash),
        goldGrams: toNumber(fields.goldGrams),
        goldPrice: goldPrice ?? toNumber(fields.goldPrice),
        other: toNumber(fields.other),
        debts: toNumber(fields.debts),
    }, rate);

    // One ledger row: label on the left, the number typed on the right with its unit
    const field = (key: keyof ZakatInput, unit: string, divider = true) => (
        <View key={key} style={[styles.row, divider && styles.rowDivider]}>
            <Text style={styles.rowLabel}>{t(`zakat.fields.${key}`)}</Text>
            <TextInput
                style={styles.rowInput}
                value={fields[key]}
                onChangeText={text => setFields(f => ({ ...f, [key]: text }))}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={theme.textSecondary}
                accessibilityLabel={t(`zakat.fields.${key}`)}
            />
            <Text style={styles.unit}>{unit}</Text>
        </View>
    );

    const stepper = (value: string, down: () => void, up: () => void, downLabel: string, upLabel: string, atMin: boolean) => (
        <View style={styles.stepper}>
            <TouchableOpacity style={styles.step} onPress={down} disabled={atMin} accessibilityRole="button" accessibilityLabel={downLabel}>
                <Minus size={16} color={atMin ? theme.border : theme.iconPrimary} />
            </TouchableOpacity>
            <Text style={styles.stepValue}>{value}</Text>
            <TouchableOpacity style={styles.step} onPress={up} accessibilityRole="button" accessibilityLabel={upLabel}>
                <Plus size={16} color={theme.iconPrimary} />
            </TouchableOpacity>
        </View>
    );

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('zakat.title')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />
            <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
                <View style={[common.segmented, common.mbLg]} accessibilityRole="radiogroup">
                    {(['fitre', 'zakat'] as Mode[]).map(m => {
                        const selected = m === mode;
                        return (
                            <TouchableOpacity
                                key={m}
                                style={[common.segment, selected && common.segmentActive]}
                                onPress={() => setMode(m)}
                                accessibilityRole="radio"
                                accessibilityState={{ selected }}
                            >
                                <Text style={[common.segmentText, selected && common.segmentTextActive]}>{t(`zakat.${m}`)}</Text>
                                {selected && <View style={common.segmentGilding} />}
                            </TouchableOpacity>
                        );
                    })}
                </View>

                {mode === 'fitre' ? (
                    <>
                        <View style={[common.groupCard, common.mbMd]}>
                            <View style={styles.row}>
                                <Text style={styles.rowLabel}>{t('zakat.people')}</Text>
                                {stepper(String(people), () => setPeople(p => Math.max(1, p - 1)), () => setPeople(p => p + 1),
                                    t('zakat.fewer'), t('zakat.more'), people <= 1)}
                            </View>
                            {/* Diyanet's amount comes with the app (FITRE_AMOUNTS): shown, not typed */}
                            <View style={[styles.row, styles.rowDivider]}>
                                <Text style={styles.rowLabel}>{t('zakat.fitrePerPerson')}</Text>
                                <Text style={[styles.readOnly, !known && styles.readOnlyMissing]}>
                                    {known ? money(known) : t('zakat.fitreNotYet')}
                                </Text>
                            </View>
                        </View>
                        <View style={styles.result}>
                            <View style={styles.resultLine}>
                                <Text style={styles.resultLabel}>{t('zakat.fitreTotal')}</Text>
                                <Text style={styles.resultValue}>{known ? money(fitreTotal) : '—'}</Text>
                            </View>
                        </View>
                    </>
                ) : (
                    <>
                        <View style={[common.groupCard, common.mbMd]}>
                            {field('cash', 'TL', false)}
                            {field('goldGrams', 'gr')}
                            {/* Today's gold price is fetched; only when it can't be reached is it typed */}
                            {goldPrice === null ? field('goldPrice', 'TL') : (
                                <View style={[styles.row, styles.rowDivider]}>
                                    <Text style={styles.rowLabel}>{t('zakat.fields.goldPrice')}</Text>
                                    <Text style={[styles.readOnly, goldPrice === undefined && styles.readOnlyMissing]}>
                                        {goldPrice === undefined ? t('zakat.goldPriceLoading') : money(goldPrice)}
                                    </Text>
                                </View>
                            )}
                            {field('other', 'TL')}
                            {field('debts', 'TL')}
                            {/* The rate, never under a fortieth */}
                            <View style={[styles.row, styles.rowDivider]}>
                                <Text style={styles.rowLabel}>{t('zakat.rate')}</Text>
                                {stepper(
                                    t('zakat.ratePercent', { value: (rate * 100).toLocaleString(locale, { maximumFractionDigits: 1 }) }),
                                    () => setRate(r => Math.max(ZAKAT_RATE, Math.round((r - ZAKAT_RATE_STEP) * 1000) / 1000)),
                                    () => setRate(r => Math.round((r + ZAKAT_RATE_STEP) * 1000) / 1000),
                                    t('zakat.rateDown'), t('zakat.rateUp'), rate <= ZAKAT_RATE,
                                )}
                            </View>
                        </View>
                        <View style={styles.result}>
                            <View style={styles.resultLine}>
                                <Text style={styles.resultLabel}>{t('zakat.zakatDue')}</Text>
                                <Text style={styles.resultValue}>{money(zakat.amount)}</Text>
                            </View>
                            {/* Only the one thing worth saying: that nothing is due below the nisab */}
                            {(goldPrice ?? toNumber(fields.goldPrice)) > 0 && !zakat.due && zakat.net > 0 && (
                                <Text style={styles.resultNote}>{t('zakat.belowNisab', { nisab: money(zakat.nisab) })}</Text>
                            )}
                        </View>
                    </>
                )}
            </ScrollView>
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme, _common: CommonStyles) => StyleSheet.create({
    content: {
        width: '100%',
        maxWidth: 520,
        alignSelf: 'center',
        paddingHorizontal: SPACING.lg,
        paddingTop: SPACING.md,
        paddingBottom: SPACING.xl,
    },
    // Ledger rows: what it is on the left, the amount on the right, one line each
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        minHeight: 56,
        paddingHorizontal: SPACING.md,
        paddingVertical: SPACING.xs,
    },
    rowDivider: {
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: theme.border,
    },
    rowLabel: {
        flex: 1,
        fontSize: FONT_SIZES.medium,
        color: theme.text,
    },
    // Typed amounts sit right-aligned on a hairline, like a figure written into a ledger
    rowInput: {
        width: 120,
        paddingVertical: SPACING.xs,
        paddingHorizontal: 0,
        textAlign: 'right',
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        fontVariant: ['tabular-nums'],
        color: theme.text,
        borderBottomWidth: 1,
        borderBottomColor: theme.border,
    },
    unit: {
        width: 22,
        fontSize: FONT_SIZES.small,
        color: theme.textSecondary,
    },
    readOnly: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        fontVariant: ['tabular-nums'],
        color: theme.text,
    },
    readOnlyMissing: {
        fontSize: FONT_SIZES.small + 1,
        fontWeight: '400',
        color: theme.textSecondary,
    },
    stepper: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: RADIUS.md,
        borderWidth: 1,
        borderColor: theme.border,
    },
    step: {
        width: 40,
        height: 40,
        alignItems: 'center',
        justifyContent: 'center',
    },
    stepValue: {
        minWidth: 36,
        textAlign: 'center',
        fontSize: FONT_SIZES.medium,
        fontWeight: '700',
        fontVariant: ['tabular-nums'],
        color: theme.text,
    },
    // The total on the season's ink green, the figure in the same serif as the Üç aylar hero
    result: {
        padding: SPACING.lg,
        borderRadius: RADIUS.lg,
        backgroundColor: theme.featured,
        gap: SPACING.sm,
    },
    resultLine: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'baseline',
        justifyContent: 'space-between',
        columnGap: SPACING.md,
    },
    resultLabel: {
        fontSize: FONT_SIZES.small + 1,
        color: theme.featuredMuted,
    },
    resultValue: {
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: 28,
        lineHeight: 36,
        fontVariant: ['tabular-nums'],
        color: theme.featuredText,
    },
    resultNote: {
        paddingTop: SPACING.sm,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: theme.featuredIcon + '66',
        fontSize: FONT_SIZES.small + 1,
        lineHeight: 20,
        color: theme.featuredIcon,
    },
});
