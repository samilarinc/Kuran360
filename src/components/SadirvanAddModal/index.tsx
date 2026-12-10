import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, Modal, TouchableOpacity, StyleSheet, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LocateFixed } from 'lucide-react-native';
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
import { RADIUS, SPACING, Theme } from '@/theme';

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
    const locale = i18n.language === 'en' ? 'en-US' : 'tr-TR';

    const [center, setCenter] = useState<MapPoint>(start);
    const [point, setPoint] = useState<MapPoint>(start);
    const [name, setName] = useState('');
    const [nameTouched, setNameTouched] = useState(false);
    const [mosques, setMosques] = useState<NearbyMosque[]>([]);
    const [mosque, setMosque] = useState<LinkedMosque | null>(null);
    const [existing, setExisting] = useState<Sadirvan[]>([]);
    const [saving, setSaving] = useState(false);
    const lookedUp = useRef<MapPoint | null>(null);

    useEffect(() => {
        if (!visible) return;
        setCenter(start);
        setPoint(start);
        setName('');
        setNameTouched(false);
        setMosque(null);
        setMosques([]);
        setExisting([]);
        lookedUp.current = null;
    }, [visible, start]);

    // Mosques and already added şadırvans around the pin, once it settles
    useEffect(() => {
        if (!visible) return;
        if (lookedUp.current && distanceM(lookedUp.current, point) < REFETCH_DISTANCE_M) return;
        const timer = setTimeout(() => {
            lookedUp.current = point;
            fetchNearby(point, DUPLICATE_RADIUS_M).then(setExisting).catch(() => setExisting([]));
            fetchNearbyMosques(point).then(setMosques).catch(() => setMosques([]));
        }, LOOKUP_DELAY_MS);
        return () => clearTimeout(timer);
    }, [visible, point]);

    const pickMosque = (picked: LinkedMosque | null) => {
        setMosque(picked);
        if (!nameTouched) setName(picked ? t('sadirvan.defaultName', { mosque: picked.name }) : '');
    };

    const locate = async () => {
        const here = await getCurrentPoint(true).catch(() => null);
        if (here) {
            setCenter(here);
            setPoint(here);
        }
    };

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

    return (
        <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
            <SafeAreaView edges={['left', 'right', 'bottom']} style={common.container}>
                <AppHeader title={t('sadirvan.add')} showBackButton onBackPress={onClose} />
                <KeyboardAvoidingView style={common.flex1} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                    {MAP_AVAILABLE && (
                        <View style={styles.mapArea}>
                            <LeafletMap center={center} zoom={18} picking onPick={setPoint} style={StyleSheet.absoluteFill} />
                            <TouchableOpacity style={styles.locateButton} onPress={locate} accessibilityLabel={t('sadirvan.myLocation')}>
                                <LocateFixed size={20} color={theme.primary} />
                            </TouchableOpacity>
                        </View>
                    )}
                    <ScrollView style={styles.form} contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
                        {existing.length > 0 && (
                            <View style={[common.sectionCardCompact, common.mbMd]}>
                                <Text style={[common.sectionLabel, common.mbXs]}>{t('sadirvan.existingNearby')}</Text>
                                {existing.map(item => (
                                    <TouchableOpacity key={item.id} onPress={() => onOpenExisting(item.id)} style={styles.existingRow} accessibilityRole="button">
                                        <Text style={common.textStrong}>{item.name}</Text>
                                        <Text style={common.smallText}>{formatDistance(distanceM(point, item), locale)}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        )}

                        {mosques.length > 0 && (
                            <View style={common.mbMd}>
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

                        <Text style={[common.sectionLabel, common.mbXs]}>{t('sadirvan.name')}</Text>
                        <TextInput
                            style={[common.input, common.mbMd]}
                            value={name}
                            onChangeText={value => {
                                setName(value);
                                setNameTouched(true);
                            }}
                            maxLength={MAX_NAME_LENGTH}
                            placeholder={t('sadirvan.namePlaceholder')}
                            placeholderTextColor={theme.textSecondary}
                        />
                        <AppButton title={t('sadirvan.save')} onPress={save} disabled={!name.trim() || saving} loading={saving} />
                    </ScrollView>
                </KeyboardAvoidingView>
            </SafeAreaView>
        </Modal>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) =>
    StyleSheet.create({
        mapArea: {
            flex: 1,
            minHeight: 240,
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
        form: {
            flexGrow: 0,
            maxHeight: '55%',
        },
        formContent: {
            padding: SPACING.lg,
        },
        existingRow: {
            ...common.rowBetween,
            paddingVertical: SPACING.sm,
            borderRadius: RADIUS.sm,
        },
    });
