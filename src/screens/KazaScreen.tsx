import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, Modal, TextInput, Platform, StyleSheet } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Minus, Moon, Plus, UtensilsCrossed, type LucideIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { AppHeader } from '@/components/AppHeader';
import { PRAYER_ICONS } from '@/constants/prayerIcons';
import {
    KAZA_PRAYERS,
    KazaCounts,
    KazaKey,
    daysBetween,
    daysOfSpan,
    loadKaza,
    makeUpOne,
    subscribeKaza,
    updateKaza,
    withPrayerDays,
} from '@/services/kazaTracker';
import { importFastAnswers } from '@/services/fastLog';
import { createStyles } from './KazaScreen.styles';
import { guideTarget } from '@/services/guide';

interface KazaScreenProps {
    navigation: any;
}

/** Each prayer's icon and its index in theme.prayerColors (PRAYER_KEYS order); the vitir follows yatsı */
const PRAYER_LOOK: Record<typeof KAZA_PRAYERS[number], { icon: LucideIcon; color: number }> = {
    sabah: { icon: PRAYER_ICONS[0], color: 0 },
    ogle: { icon: PRAYER_ICONS[2], color: 2 },
    ikindi: { icon: PRAYER_ICONS[3], color: 3 },
    aksam: { icon: PRAYER_ICONS[4], color: 4 },
    yatsi: { icon: PRAYER_ICONS[5], color: 5 },
    vitir: { icon: Moon, color: 5 },
};

type AddMode = 'span' | 'range';

const toInputDate = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const toNumber = (text: string) => Math.max(0, Number.parseInt(text.replace(/\D/g, ''), 10) || 0);

export const KazaScreen: React.FC<KazaScreenProps> = ({ navigation }) => {
    const { t, i18n } = useTranslation();
    const { theme, common, isDarkMode } = useTheme();
    const styles = useThemedStyles(createStyles);
    const locale = i18n.language === 'en' ? 'en-US' : 'tr-TR';
    const format = (n: number) => n.toLocaleString(locale);

    const [counts, setCounts] = useState<KazaCounts | null>(null);
    // Typing a count by hand
    const [editing, setEditing] = useState<KazaKey | null>(null);
    const [editText, setEditText] = useState('');
    // Adding a span of prayers
    const [adding, setAdding] = useState(false);
    const [addMode, setAddMode] = useState<AddMode>('span');
    const [span, setSpan] = useState({ years: '', months: '', days: '' });
    const [range, setRange] = useState<{ start: Date; end: Date }>({ start: new Date(), end: new Date() });
    const [datePicker, setDatePicker] = useState<'start' | 'end' | null>(null);

    useEffect(() => {
        // A Ramazan day answered "Tutmadım" on the iftar notification counts as owed once it joins the fasting log
        void importFastAnswers().catch(() => { }).then(loadKaza).then(setCounts);
        // Changes from the fasting log or the account sync show while the screen is open
        return subscribeKaza(setCounts);
    }, []);

    if (!counts) return <View style={common.container} />;

    // From the stored counts, which the account sync may have changed since this screen read them
    const change = (next: (current: KazaCounts) => KazaCounts) => {
        setCounts(current => current && next(current));
        updateKaza(next).then(setCounts).catch(() => { });
    };

    const prayerTotal = KAZA_PRAYERS.reduce((sum, key) => sum + counts[key], 0);
    const addDays = addMode === 'span'
        ? daysOfSpan(toNumber(span.years), toNumber(span.months), toNumber(span.days))
        : daysBetween(range.start, range.end);

    const openEdit = (key: KazaKey) => {
        setEditText(String(counts[key]));
        setEditing(key);
    };

    const saveEdit = () => {
        if (editing) {
            const value = toNumber(editText);
            change(current => ({ ...current, [editing]: value }));
        }
        setEditing(null);
    };

    const closeAdd = () => {
        setAdding(false);
        setSpan({ years: '', months: '', days: '' });
        setDatePicker(null);
    };

    const confirmAdd = () => {
        if (addDays > 0) change(current => withPrayerDays(current, addDays));
        closeAdd();
    };

    const label = (key: KazaKey) => t(`kaza.names.${key}`);

    const renderRow = (key: KazaKey, Icon: LucideIcon, color: string, last: boolean) => (
        <View
            key={key}
            ref={key === KAZA_PRAYERS[0] ? guideTarget('kaza-row') : undefined}
            collapsable={key === KAZA_PRAYERS[0] ? false : undefined}
            style={[styles.row, !last && styles.rowDivider]}
        >
            <View style={[styles.iconWrap, { backgroundColor: color + '1F' }]}>
                <Icon size={18} color={color} />
            </View>
            <Text style={[common.text, common.flex1]}>{label(key)}</Text>
            <TouchableOpacity
                onPress={() => openEdit(key)}
                style={styles.countButton}
                accessibilityRole="button"
                accessibilityLabel={t('kaza.editA11y', { name: label(key), count: counts[key] })}
            >
                <Text style={[styles.count, counts[key] === 0 && styles.countZero]}>{format(counts[key])}</Text>
            </TouchableOpacity>
            <TouchableOpacity
                onPress={() => makeUpOne(key).then(setCounts).catch(() => { })}
                disabled={counts[key] === 0}
                style={[styles.stepButton, counts[key] === 0 && common.disabled]}
                accessibilityRole="button"
                accessibilityLabel={t('kaza.makeUpA11y', { name: label(key) })}
            >
                <Minus size={18} color={theme.text} />
            </TouchableOpacity>
            <TouchableOpacity
                onPress={() => change(current => ({ ...current, [key]: current[key] + 1 }))}
                style={styles.stepButton}
                accessibilityRole="button"
                accessibilityLabel={t('kaza.addA11y', { name: label(key) })}
            >
                <Plus size={18} color={theme.text} />
            </TouchableOpacity>
        </View>
    );

    const renderDate = (which: 'start' | 'end') => {
        const value = range[which];
        const set = (date: Date) => setRange(current => ({ ...current, [which]: date }));
        return (
            <View style={common.flex1}>
                <Text style={common.inputLabel}>{t(which === 'start' ? 'kaza.rangeStart' : 'kaza.rangeEnd')}</Text>
                {Platform.OS === 'web' ? (
                    <input
                        type="date"
                        value={toInputDate(value)}
                        max={toInputDate(new Date())}
                        onChange={(e: any) => e.target.value && set(new Date(`${e.target.value}T12:00:00`))}
                        style={{ ...(StyleSheet.flatten(common.input) as any), fontFamily: 'inherit', colorScheme: isDarkMode ? 'dark' : 'light' }}
                    />
                ) : (
                    <TouchableOpacity style={common.input} onPress={() => setDatePicker(which)}>
                        <Text style={common.text}>{value.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })}</Text>
                    </TouchableOpacity>
                )}
            </View>
        );
    };

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('kaza.title')}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />
            <ScrollView keepPlace="visit" contentContainerStyle={styles.content}>
                {/* What is owed, at a glance */}
                <View style={styles.summary}>
                    <View style={styles.summaryPart}>
                        <Text style={styles.summaryNumber}>{format(prayerTotal)}</Text>
                        <Text style={styles.summaryLabel}>{t('kaza.prayersOwed', { count: prayerTotal })}</Text>
                    </View>
                    <View style={styles.summaryRule} />
                    <View style={styles.summaryPart}>
                        <Text style={styles.summaryNumber}>{format(counts.oruc)}</Text>
                        <Text style={styles.summaryLabel}>{t('kaza.fastsOwed', { count: counts.oruc })}</Text>
                    </View>
                </View>

                <Text style={common.groupLabel}>{t('kaza.prayers')}</Text>
                <View style={common.groupCard}>
                    {KAZA_PRAYERS.map((key, i) =>
                        renderRow(key, PRAYER_LOOK[key].icon, theme.prayerColors[PRAYER_LOOK[key].color], i === KAZA_PRAYERS.length - 1))}
                </View>
                <TouchableOpacity ref={guideTarget('kaza-add-span')} style={[common.button, common.buttonOutline, styles.addButton]} onPress={() => setAdding(true)}>
                    <Plus size={16} color={theme.primary} />
                    <Text style={common.buttonTextOutline}>{t('kaza.addSpan')}</Text>
                </TouchableOpacity>

                <Text style={common.groupLabel}>{t('kaza.fasting')}</Text>
                <View style={common.groupCard}>
                    {renderRow('oruc', UtensilsCrossed, theme.primary, true)}
                </View>

                <Text style={styles.footnote}>{t('kaza.footnote')}</Text>
            </ScrollView>

            {/* A count typed by hand */}
            <Modal visible={editing !== null} transparent animationType="fade" onRequestClose={() => setEditing(null)}>
                <View style={common.modalOverlay}>
                    <View style={[common.modalContent, styles.modal]}>
                        <Text style={common.modalTitle}>{editing ? label(editing) : ''}</Text>
                        <TextInput
                            style={[common.input, styles.bigInput]}
                            value={editText}
                            onChangeText={setEditText}
                            keyboardType="number-pad"
                            autoFocus
                            selectTextOnFocus
                            onSubmitEditing={saveEdit}
                            accessibilityLabel={t('kaza.countLabel')}
                        />
                        <View style={common.modalButtonsRow}>
                            <TouchableOpacity style={[common.button, common.buttonMuted]} onPress={() => setEditing(null)}>
                                <Text style={common.text}>{t('kaza.cancel')}</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={[common.button, common.buttonPrimary]} onPress={saveEdit}>
                                <Text style={common.buttonTextPrimary}>{t('kaza.save')}</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* A span of missed prayers, from a length of time or a date range */}
            <Modal visible={adding} transparent animationType="fade" onRequestClose={closeAdd}>
                <View style={common.modalOverlay}>
                    <View style={[common.modalContent, styles.modal]}>
                        <Text style={common.modalTitle}>{t('kaza.addSpan')}</Text>
                        <View style={[common.segmented, common.mbMd]} accessibilityRole="radiogroup">
                            {(['span', 'range'] as AddMode[]).map(mode => {
                                const selected = mode === addMode;
                                return (
                                    <TouchableOpacity
                                        key={mode}
                                        style={[common.segment, selected && common.segmentActive]}
                                        onPress={() => setAddMode(mode)}
                                        accessibilityRole="radio"
                                        accessibilityState={{ selected }}
                                    >
                                        <Text style={[common.segmentText, selected && common.segmentTextActive]}>
                                            {t(mode === 'span' ? 'kaza.modeSpan' : 'kaza.modeRange')}
                                        </Text>
                                        {selected && <View style={common.segmentGilding} />}
                                    </TouchableOpacity>
                                );
                            })}
                        </View>

                        {addMode === 'span' ? (
                            <View style={styles.fields}>
                                {(['years', 'months', 'days'] as const).map(part => (
                                    <View key={part} style={common.flex1}>
                                        <Text style={common.inputLabel}>{t(`kaza.${part}`)}</Text>
                                        <TextInput
                                            style={common.input}
                                            value={span[part]}
                                            onChangeText={text => setSpan(current => ({ ...current, [part]: text }))}
                                            keyboardType="number-pad"
                                            placeholder="0"
                                            placeholderTextColor={theme.textSecondary}
                                        />
                                    </View>
                                ))}
                            </View>
                        ) : (
                            <View style={styles.fields}>
                                {renderDate('start')}
                                {renderDate('end')}
                            </View>
                        )}
                        {datePicker && Platform.OS !== 'web' && (
                            <DateTimePicker
                                value={range[datePicker]}
                                mode="date"
                                maximumDate={new Date()}
                                locale={locale}
                                onChange={(_: any, date?: Date) => {
                                    const which = datePicker;
                                    setDatePicker(null);
                                    if (date) setRange(current => ({ ...current, [which]: date }));
                                }}
                            />
                        )}

                        <Text style={styles.preview}>
                            {addDays > 0 ? t('kaza.addPreview', { count: addDays, days: format(addDays) }) : t('kaza.addEmpty')}
                        </Text>

                        <View style={common.modalButtonsRow}>
                            <TouchableOpacity style={[common.button, common.buttonMuted]} onPress={closeAdd}>
                                <Text style={common.text}>{t('kaza.cancel')}</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[common.button, common.buttonPrimary, addDays === 0 && common.disabled]}
                                onPress={confirmAdd}
                                disabled={addDays === 0}
                            >
                                <Text style={common.buttonTextPrimary}>{t('kaza.add')}</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
};
