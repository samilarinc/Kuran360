import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, Modal, TouchableOpacity, StyleSheet, Alert, Keyboard, KeyboardAvoidingView, Platform, Pressable, ActivityIndicator, Linking } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LocateFixed, LocateOff } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { RadioListRow } from '@/components/RadioListRow';
import { MAP_AVAILABLE, MapPoint, LeafletMap } from '@/components/LeafletMap';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import {
    addSadirvan, distanceM, DUPLICATE_RADIUS_M, fetchNearby, fetchNearbyMosques, formatDistance, getCurrentPoint, LinkedMosque,
    MAX_NAME_LENGTH, NearbyMosque, Sadirvan,
} from '@/services/sadirvan';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';

interface SadirvanAddModalProps {
    visible: boolean;
    uid: string;
    /** Where the pin starts: the user's position */
    start: MapPoint;
    onClose: () => void;
    onAdded: (id: string) => void;
    onOpenExisting: (id: string) => void;
}

/** The pin is looked around again once it has moved this far */
const REFETCH_DISTANCE_M = 30;
const LOOKUP_DELAY_MS = 700;

/** A new şadırvan: the pin on the map, an optional mosque nearby to link, and a name */
export const SadirvanAddModal: React.FC<SadirvanAddModalProps> = ({ visible, uid, start, onClose, onAdded, onOpenExisting }) => {
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const insets = useSafeAreaInsets();
    const locale = i18n.language === 'en' ? 'en-US' : 'tr-TR';

    const [keyboardShown, setKeyboardShown] = useState(false);
    const [center, setCenter] = useState<MapPoint>(start);
    const [recenter, setRecenter] = useState(0);
    // The locate button: idle, looking for a fix, or without permission
    const [locating, setLocating] = useState<'idle' | 'searching' | 'denied'>('idle');
    const [locateLabel, setLocateLabel] = useState(false);
    const [point, setPoint] = useState<MapPoint>(start);
    const [name, setName] = useState('');
    // Typed by the user: picking a mosque no longer fills the name in
    const nameTouched = useRef(false);
    const [mosques, setMosques] = useState<NearbyMosque[]>([]);
    const [mosque, setMosque] = useState<LinkedMosque | null>(null);
    // For the lookup callback, which outlives the render it started in
    const mosqueRef = useRef<LinkedMosque | null>(null);
    mosqueRef.current = mosque;
    const [existing, setExisting] = useState<Sadirvan[]>([]);
    const [saving, setSaving] = useState(false);
    const lookedUp = useRef<MapPoint | null>(null);

    useEffect(() => {
        if (!visible) return;
        setCenter(start);
        setPoint(start);
        setName('');
        nameTouched.current = false;
        setMosque(null);
        setMosques([]);
        setExisting([]);
        lookedUp.current = null;
    }, [visible, start]);

    // The keyboard covers the navigation bar, so the bottom bar drops its inset while it is open
    useEffect(() => {
        const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardShown(true));
        const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboardShown(false));
        return () => {
            show.remove();
            hide.remove();
        };
    }, []);

    // Mosques and already added şadırvans around the pin, once it settles
    useEffect(() => {
        if (!visible) return;
        if (lookedUp.current && distanceM(lookedUp.current, point) < REFETCH_DISTANCE_M) return;
        const timer = setTimeout(() => {
            lookedUp.current = point;
            fetchNearby(point, DUPLICATE_RADIUS_M).then(setExisting).catch(() => setExisting([]));
            fetchNearbyMosques(point)
                .then(found => {
                    setMosques(found);
                    // The pin moved away from the linked mosque: unlink it (and drop the name it filled in)
                    const linked = mosqueRef.current;
                    if (linked && !found.some(m => m.osmId === linked.osmId)) pickMosque(null);
                })
                .catch(() => setMosques([]));
        }, LOOKUP_DELAY_MS);
        return () => clearTimeout(timer);
        // pickMosque reads refs, setters and t, so an earlier render's copy is as good as the latest
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [visible, point]);

    function pickMosque(picked: LinkedMosque | null) {
        mosqueRef.current = picked;
        setMosque(picked);
        if (!nameTouched.current) setName(picked ? t('sadirvan.defaultName', { mosque: picked.name }) : '');
    }

    const locate = async () => {
        if (locating === 'searching') return;
        if (locating === 'denied' && Platform.OS !== 'web') {
            Linking.openSettings();
            return;
        }
        setLocating('searching');
        const here = await getCurrentPoint(true).catch(() => null);
        if (here) {
            setCenter(here);
            setPoint(here);
            setRecenter(n => n + 1);
        }
        setLocating(here ? 'idle' : 'denied');
    };
    const locateStatus = locating === 'searching' ? t('sadirvan.locating') : locating === 'denied' ? t('sadirvan.locationDenied') : t('sadirvan.myLocation');

    const save = async () => {
        if (!name.trim()) return;
        setSaving(true);
        try {
            onAdded(await addSadirvan(uid, name, point, mosque));
        } catch (error: any) {
            const reason = error?.message === 'limit' ? 'limitError' : error?.message === 'too-soon' ? 'tooSoonError' : 'addError';
            if (reason === 'addError') console.error('Error adding şadırvan:', error);
            Alert.alert(t('sadirvan.add'), t(`sadirvan.${reason}`));
        } finally {
            setSaving(false);
        }
    };

    const canSave = !!name.trim() && !saving;

    // Edge-to-edge (Android always, iOS full screen): the modal draws under the system bars, so it pads itself
    // like ScreenWrapper does for screens. Android no longer resizes the window for the keyboard, so the
    // keyboard avoiding view pads on both platforms.
    return (
        <Modal visible={visible} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
            <View style={[common.container, { paddingLeft: insets.left, paddingRight: insets.right }]}>
                <View style={[styles.statusBar, { height: insets.top }]} />
                <AppHeader title={t('sadirvan.add')} showBackButton onBackPress={onClose} showControls={false} />
                <KeyboardAvoidingView style={common.flex1} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
                    <View style={common.flex1}>
                        {MAP_AVAILABLE && (
                            <View style={styles.mapArea}>
                                <LeafletMap center={center} recenter={recenter} zoom={18} picking onPick={setPoint} style={StyleSheet.absoluteFill} />
                                {locateLabel && (
                                    <View style={styles.locateLabel} pointerEvents="none">
                                        <Text style={styles.locateLabelText}>{locateStatus}</Text>
                                    </View>
                                )}
                                <Pressable
                                    style={[styles.locateButton, locating !== 'idle' && styles.locateButtonOff]}
                                    onPress={locate}
                                    onHoverIn={() => setLocateLabel(true)}
                                    onHoverOut={() => setLocateLabel(false)}
                                    accessibilityRole="button"
                                    accessibilityLabel={locateStatus}
                                    accessibilityState={{ disabled: locating === 'searching' || (locating === 'denied' && Platform.OS === 'web'), busy: locating === 'searching' }}
                                >
                                    {locating === 'searching'
                                        ? <ActivityIndicator size="small" color={theme.textSecondary} />
                                        : locating === 'denied'
                                            ? <LocateOff size={20} color={theme.textSecondary} />
                                            : <LocateFixed size={20} color={theme.primary} />}
                                </Pressable>
                            </View>
                        )}
                        {(existing.length > 0 || mosques.length > 0) && (
                            <ScrollView
                                style={MAP_AVAILABLE ? styles.form : common.flex1}
                                contentContainerStyle={styles.formContent}
                                keyboardShouldPersistTaps="handled"
                            >
                                {existing.length > 0 && (
                                    <View style={common.sectionCardCompact}>
                                        <Text style={[common.sectionLabel, common.mbXs]}>{t('sadirvan.existingNearby')}</Text>
                                        {existing.map(item => (
                                            <TouchableOpacity key={item.id} onPress={() => onOpenExisting(item.id)} style={styles.existingRow} accessibilityRole="button">
                                                <Text style={[common.textStrong, common.flex1]} numberOfLines={1}>{item.name}</Text>
                                                <Text style={common.smallText}>{formatDistance(distanceM(point, item), locale)}</Text>
                                            </TouchableOpacity>
                                        ))}
                                    </View>
                                )}

                                {mosques.length > 0 && (
                                    <View>
                                        <Text style={[common.sectionLabel, common.mbXs]}>{t('sadirvan.nearbyMosques')}</Text>
                                        <View style={common.groupCard}>
                                            <RadioListRow title={t('sadirvan.noMosque')} selected={!mosque} onPress={() => pickMosque(null)} />
                                            {mosques.map(m => (
                                                <RadioListRow
                                                    key={m.osmId}
                                                    title={m.name}
                                                    note={formatDistance(m.distanceM, locale)}
                                                    selected={mosque?.osmId === m.osmId}
                                                    onPress={() => pickMosque({ name: m.name, osmId: m.osmId })}
                                                />
                                            ))}
                                        </View>
                                    </View>
                                )}
                            </ScrollView>
                        )}
                    </View>

                    {/* The name and save stay pinned above the keyboard, so what is typed is always in view */}
                    <View style={[styles.bar, { paddingBottom: SPACING.md + (keyboardShown ? 0 : insets.bottom) }]}>
                        <TextInput
                            style={[common.input, styles.nameInput]}
                            value={name}
                            onChangeText={value => {
                                setName(value);
                                nameTouched.current = true;
                            }}
                            maxLength={MAX_NAME_LENGTH}
                            placeholder={t('sadirvan.namePlaceholder')}
                            placeholderTextColor={theme.textSecondary}
                            selectionColor={theme.primary}
                            accessibilityLabel={t('sadirvan.name')}
                            returnKeyType="done"
                            onSubmitEditing={() => canSave && save()}
                        />
                        <AppButton title={t('sadirvan.save')} onPress={save} disabled={!canSave} loading={saving} />
                    </View>
                </KeyboardAvoidingView>
            </View>
        </Modal>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) =>
    StyleSheet.create({
        statusBar: {
            backgroundColor: theme.primary,
        },
        mapArea: {
            flex: 1,
            minHeight: 120,
        },
        locateButton: {
            position: 'absolute',
            right: SPACING.md,
            bottom: SPACING.md,
            width: 44,
            height: 44,
            borderRadius: 22,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.cardBackground,
            borderWidth: 1,
            borderColor: theme.border,
        },
        locateButtonOff: {
            opacity: 0.7,
        },
        // Hover status beside the locate button (web)
        locateLabel: {
            position: 'absolute',
            right: SPACING.md + 44 + SPACING.sm,
            bottom: SPACING.md + 10,
            paddingHorizontal: SPACING.sm,
            paddingVertical: 4,
            borderRadius: RADIUS.sm,
            backgroundColor: theme.cardBackground,
            borderWidth: 1,
            borderColor: theme.border,
        },
        locateLabelText: {
            fontSize: FONT_SIZES.small,
            color: theme.text,
        },
        form: {
            flexGrow: 0,
            maxHeight: '40%',
        },
        formContent: {
            padding: SPACING.lg,
            gap: SPACING.md,
        },
        existingRow: {
            ...common.rowBetween,
            gap: SPACING.sm,
            paddingVertical: SPACING.sm,
            borderRadius: RADIUS.sm,
        },
        bar: {
            ...common.row,
            gap: SPACING.sm,
            paddingHorizontal: SPACING.lg,
            paddingTop: SPACING.md,
            backgroundColor: theme.cardBackground,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: theme.border,
        },
        nameInput: {
            flex: 1,
            marginBottom: 0,
        },
    });
