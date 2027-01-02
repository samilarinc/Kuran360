import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Sunrise } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { MethodComparison } from '@/components/MethodComparison';
import { MethodNotice } from '@/components/MethodNotice';
import { RadioListRow } from '@/components/RadioListRow';
import { ScrollView } from '@/components/Scrollable';
import { ValueRow } from '@/components/ValueRow';
import { useSettings } from '@/contexts/SettingsContext';
import { CommonStyles, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { PRAYER_METHODS, PrayerMethodId } from '@/data/prayerMethods';
import { usePrayerLocation } from '@/hooks/usePrayerLocation';
import { useScreenState } from '@/hooks/useScreenState';
import { useToday } from '@/hooks/useToday';
import { useUsedMethod } from '@/hooks/useUsedMethod';
import { screenLinkProps } from '@/navigation/webLinks';
import { guideTarget } from '@/services/guide';
import type { PrayerLocation } from '@/services/prayerTimes';
import { SPACING, Theme } from '@/theme';
import { MethodOption, loadMethodOptions, orderMethods } from '@/utils/methodComparison';
import { formatLocationName } from '@/utils/placeNames';
import { AsrFactor, calcPrayerTimes } from '@/utils/prayerCalc';
import { zoneClock } from '@/utils/timeZones';

const COLUMN_WIDTH = 760;
const VIEWS = ['choose', 'compare'] as const;
const ASR_CHOICES = [[null, 'own'], [1, 'once'], [2, 'twice']] as const;

/** Which methods can be chosen at the place; worked out after the screen is drawn, kept while only the ikindi changes */
const useMethodOptions = (location: PrayerLocation): MethodOption[] | null => {
    const { id: placeId, asrFactor } = location;
    const [loaded, setLoaded] = useState<{ placeId: string; options: MethodOption[] } | null>(null);
    useEffect(() => {
        let cancelled = false;
        void loadMethodOptions(location, asrFactor ?? null, () => cancelled).then(options => {
            if (options && !cancelled) setLoaded({ placeId, options });
        });
        return () => { cancelled = true; };
        // The location is a new object on every choice of a method, which changes nothing here
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [placeId, asrFactor]);
    return loaded?.placeId === placeId ? loaded.options : null;
};

/** How the prayer times are worked out: the ikindi and the method to choose, and the methods compared for today */
export const PrayerMethodScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { width } = useWindowDimensions();
    const { updateSettings } = useSettings();
    const [view, setView] = useScreenState<typeof VIEWS[number]>('view', 'choose');

    const location = usePrayerLocation();
    const day = useToday(location.zone);
    const options = useMethodOptions(location);
    const known = useUsedMethod(location);
    const chosen = location.method ?? 'diyanet';
    // At once after a choice, while the year is still being calculated
    const used = known ?? (options?.some(({ id, problem }) => id === chosen && !problem) ? chosen : null);
    const asrFactor = location.asrFactor ?? null;

    const methods = useMemo(() => options && orderMethods(options, location.country), [options, location.country]);
    const asrTimes = useMemo(() => {
        if (!used) return null;
        const date = { year: day.getFullYear(), month: day.getMonth() + 1, day: day.getDate() };
        return ASR_CHOICES.map(([factor]) => calcPrayerTimes(location, date, used, factor ?? undefined).ikindi);
    }, [location, day, used]);

    const choose = (prayerMethod: PrayerMethodId) => updateSettings({ prayerMethod });
    const chooseAsr = (factor: AsrFactor | null) => updateSettings({ asrFactor: factor });

    const noteOf = ({ id, problem }: MethodOption) => {
        if (problem) return t(`prayerMethods.problems.${problem}`);
        if (id === methods?.local) return <Text style={styles.local}>{t(`prayerMethods.usedHere.${location.country}`)}</Text>;
        const { countries, alsoUsedIn } = PRAYER_METHODS[id];
        return (countries.length > 0 ? countries : alsoUsedIn).map(code => t(`prayerMethods.countries.${code}`)).join(', ');
    };

    return (
        <View style={common.container}>
            <AppHeader
                title={t('screenTitles.prayerMethod')}
                subtitle={formatLocationName(location)}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />
            <ScrollView keepPlace="visit" contentContainerStyle={styles.content}>
                <View ref={guideTarget('prayer-method-views')} collapsable={false} style={[common.segmented, common.mbMd]} accessibilityRole="tablist">
                    {VIEWS.map(name => {
                        const active = name === view;
                        return (
                            <TouchableOpacity
                                key={name}
                                style={[common.segment, active && common.segmentActive]}
                                onPress={() => setView(name)}
                                activeOpacity={0.8}
                                accessibilityRole="tab"
                                accessibilityState={{ selected: active }}
                                aria-selected={active}
                            >
                                <Text style={[common.segmentText, active && common.segmentTextActive]}>{t(`prayerMethods.views.${name}`)}</Text>
                                {active && <View style={common.segmentGilding} />}
                            </TouchableOpacity>
                        );
                    })}
                </View>

                <MethodNotice chosen={chosen} used={used} />

                <View style={[common.groupCard, common.mbMd]}>
                    <ValueRow icon={Sunrise} title={t('screenTitles.sun')} onPress={() => navigation.navigate('Sun')} linkProps={screenLinkProps} />
                </View>

                {view === 'choose' && (
                    <>
                        <Text style={common.groupLabel} accessibilityRole="header">{t('prayerTimesScreen.prayers.ikindi')}</Text>
                        <View ref={guideTarget('prayer-method-asr')} collapsable={false} style={[common.groupCard, common.mbLg]} accessibilityRole="radiogroup">
                            {ASR_CHOICES.map(([factor, name], i) => {
                                const time = asrTimes?.[i];
                                return (
                                    <RadioListRow
                                        key={name}
                                        title={t(`prayerMethods.asr.${name}`)}
                                        wrapTitle
                                        selected={asrFactor === factor}
                                        onPress={() => chooseAsr(factor)}
                                        accessory={time ? <Text style={styles.time}>{zoneClock(location.zone, time)}</Text> : undefined}
                                    />
                                );
                            })}
                        </View>

                        <Text style={common.groupLabel} accessibilityRole="header">{t('prayerMethods.method')}</Text>
                        <View ref={guideTarget('prayer-method-list')} collapsable={false} style={common.groupCard} accessibilityRole="radiogroup">
                            {methods ? methods.ordered.map(option => (
                                <RadioListRow
                                    key={option.id}
                                    title={t(`prayerMethods.names.${option.id}`)}
                                    wrapTitle
                                    note={noteOf(option)}
                                    selected={option.id === chosen}
                                    disabled={!!option.problem}
                                    onPress={() => choose(option.id)}
                                />
                            )) : <ActivityIndicator style={common.pLg} color={theme.primary} />}
                        </View>
                    </>
                )}

                {view === 'compare' && used && (
                    <MethodComparison
                        location={location}
                        day={day}
                        used={used}
                        chosen={chosen}
                        options={options}
                        onChoose={choose}
                        width={Math.min(width, COLUMN_WIDTH) - 2 * SPACING.md}
                    />
                )}
            </ScrollView>
        </View>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    content: {
        width: '100%',
        maxWidth: COLUMN_WIDTH,
        alignSelf: 'center',
        padding: SPACING.md,
        paddingBottom: SPACING.xl,
    },
    local: {
        fontWeight: '600',
        color: theme.accent,
    },
    time: {
        ...common.textStrong,
        fontVariant: ['tabular-nums'],
    },
});
