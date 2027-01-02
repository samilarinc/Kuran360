import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, TextInput, Modal, Platform, Alert, KeyboardAvoidingView } from 'react-native';
import { FlatList, ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { ModernSwitch } from '@/components/ModernSwitch';
import { useAuth } from '@/contexts/AuthContext';
import { HATIM_DESCRIPTION_MAX, HATIM_TITLE_MAX, HatimService } from '@/services/HatimService';
import { Hatim } from '@/types';
import { AppHeader } from '@/components/AppHeader';
import { EyeOff, Plus } from 'lucide-react-native';
import { Badge } from '@/components/Badge';
import { LoadingView } from '@/components/LoadingView';
import { acceptCommunityRules, getBlockedUsers, hasAcceptedCommunityRules } from '@/services/moderation';
import { PersonalHatimCard } from '@/components/PersonalHatimCard';
import { createPersonalHatim, usePersonalHatims } from '@/services/personalHatim';
import { dateKey, planProgress } from '@/services/threeMonths';
import { TOTAL_JUZ } from '@/data/pageMapping';
import { createStyles } from './HatimScreen.styles';
import { screenLinkProps } from '@/navigation/webLinks';
import { guideTarget } from '@/services/guide';

interface HatimScreenProps {
    navigation: any;
}

export const HatimScreen: React.FC<HatimScreenProps> = ({ navigation }) => {
    const { theme, common } = useTheme();
    const { t, i18n } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { user, userProfile } = useAuth();
    const [hatims, setHatims] = useState<Hatim[]>([]);
    const [loading, setLoading] = useState(true);
    const [modalVisible, setModalVisible] = useState(false);
    const [newTitle, setNewTitle] = useState('');
    const [newDesc, setNewDesc] = useState('');
    const [newDeadline, setNewDeadline] = useState<Date | null>(null);
    const [isPrivate, setIsPrivate] = useState(false);
    const [showDatePicker, setShowDatePicker] = useState(false);
    const [showTimePicker, setShowTimePicker] = useState(false);
    const [creating, setCreating] = useState(false);
    const [hasDeadline, setHasDeadline] = useState(false);
    const personalHatims = usePersonalHatims();
    // The list only scrolls when its content is taller than the screen: no empty scrolling or bounce
    const [listHeight, setListHeight] = useState(0);
    const [contentHeight, setContentHeight] = useState(0);

    const fetchHatims = useCallback(async () => {
        try {
            setLoading(true);
            const [data, blocked] = await Promise.all([HatimService.getHatims(user?.uid), getBlockedUsers()]);
            // Hatims of users blocked on this device are hidden
            setHatims(data.filter(h => !blocked.includes(h.creatorId)));
        } catch (error) {
            console.error('Error fetching hatims:', error);
        } finally {
            setLoading(false);
        }
    }, [user?.uid]);

    useEffect(() => {
        void fetchHatims();
    }, [fetchHatims]);

    const createHatim = async () => {
        if (!newTitle.trim() || !user) return;
        try {
            setCreating(true);
            const deadline = hasDeadline && newDeadline ? newDeadline.getTime() : undefined;
            await HatimService.createHatim(newTitle, newDesc, user.uid, userProfile?.displayName || user.displayName || t('profileScreen.defaultUserName'), deadline, isPrivate);
            setNewTitle('');
            setNewDesc('');
            setNewDeadline(null);
            setIsPrivate(false);
            setModalVisible(false);
            setHasDeadline(false);
            void fetchHatims();
        } catch (error: any) {
            console.error('Error creating hatim:', error);
            Alert.alert(t('hatimDetailScreen.loadErrorTitle'), t(error?.message === 'limit' ? 'hatimScreen.limitError' : 'hatimScreen.createError'));
        } finally {
            setCreating(false);
        }
    };

    // Public hatims are seen by everyone: the community rules are accepted once before the first one.
    // A private hatim is the user's own, so it is created without them.
    const handleCreate = async () => {
        if (!newTitle.trim()) return;
        // A personal hatim is read page by page and stays on this device
        if (isPrivate) {
            try {
                await createPersonalHatim(newTitle, hasDeadline && newDeadline ? newDeadline : undefined);
            } catch (error) {
                console.error('Error creating personal hatim:', error);
                Alert.alert(t('hatimDetailScreen.loadErrorTitle'), t('hatimScreen.createError'));
                return;
            }
            setNewTitle('');
            setNewDesc('');
            setNewDeadline(null);
            setIsPrivate(false);
            setHasDeadline(false);
            setModalVisible(false);
            return;
        }
        if (!user) return;
        if (await hasAcceptedCommunityRules()) {
            void createHatim();
            return;
        }
        const accept = () => acceptCommunityRules().finally(createHatim);
        Alert.alert(t('moderation.rulesTitle'), t('moderation.rulesMessage'), [
            { text: t('hatimDetailScreen.cancel'), style: 'cancel' },
            { text: t('moderation.rulesAccept'), onPress: accept },
        ]);
    };

    const onDateChange = (_event: any, selectedDate?: Date) => {
        setShowDatePicker(Platform.OS === 'ios');
        if (selectedDate) {
            const currentDeadline = newDeadline || new Date();
            currentDeadline.setFullYear(selectedDate.getFullYear());
            currentDeadline.setMonth(selectedDate.getMonth());
            currentDeadline.setDate(selectedDate.getDate());
            setNewDeadline(new Date(currentDeadline));
            if (Platform.OS !== 'ios' && !isPrivate) setShowTimePicker(true);
        }
    };

    const onTimeChange = (_event: any, selectedTime?: Date) => {
        setShowTimePicker(Platform.OS === 'ios');
        if (selectedTime) {
            const currentDeadline = newDeadline || new Date();
            currentDeadline.setHours(selectedTime.getHours());
            currentDeadline.setMinutes(selectedTime.getMinutes());
            setNewDeadline(new Date(currentDeadline));
        }
    };

    // A shared hatim: its 30 juz as tiles, filled when read and tinted gold while someone has taken them
    const renderHatimItem = ({ item, index }: { item: Hatim; index: number }) => {
        const completedParts = item.parts.filter(p => p.isCompleted).length;
        const last = index === hatims.length - 1;

        return (
            <TouchableOpacity
                ref={index === 0 ? guideTarget('hatim-shared') : undefined}
                style={[common.joinedRow, index === 0 ? common.joinedRowFirst : common.joinedRowDivider, last && common.joinedRowLast]}
                onPress={() => navigation.navigate('HatimDetail', { hatimId: item.id })}
                {...screenLinkProps}
                accessibilityRole="button"
            >
                <View style={common.rowBetween}>
                    <View style={styles.groupTitleRow}>
                        <Text style={styles.groupTitle} numberOfLines={1}>{item.title}</Text>
                        {item.isPrivate && <EyeOff size={14} color={theme.textSecondary} accessibilityLabel={t('hatimScreen.private')} />}
                    </View>
                    <Text style={styles.groupCount}>{t('hatimScreen.juzProgress', { count: completedParts })}</Text>
                </View>
                <View style={[common.rowBetween, styles.groupMeta]}>
                    <Text style={styles.groupCreator} numberOfLines={1}>{item.creatorName}</Text>
                    {item.isCompleted ? (
                        <Badge variant="plain" label={t('hatimScreen.completed')} color={theme.primary} size="small" />
                    ) : item.isLocked ? (
                        <Badge variant="plain" label={t('hatimScreen.locked')} color={theme.textSecondary} size="small" />
                    ) : null}
                </View>
                <View style={styles.tiles} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                    {Array.from({ length: TOTAL_JUZ }, (_, i) => {
                        const part = item.parts.find(p => p.partNumber === i + 1);
                        return (
                            <View
                                key={i}
                                style={[styles.tile, part?.isCompleted ? styles.tileRead : part?.claimedById ? styles.tileTaken : null]}
                            />
                        );
                    })}
                </View>
            </TouchableOpacity>
        );
    };

    // The pace a personal hatim's end day asks for, shown while picking it
    const pitch = isPrivate && hasDeadline && newDeadline
        ? planProgress({ startedAt: dateKey(new Date()) }, 0, newDeadline).pagesPerDay
        : null;

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.hatim')}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />

            {loading ? (
                <LoadingView />
            ) : (
                <View style={styles.listWrapper}>
                    <FlatList
                        keepPlace="visit"
                        data={hatims}
                        renderItem={renderHatimItem}
                        keyExtractor={item => item.id}
                        scrollEnabled={contentHeight > listHeight}
                        onLayout={e => setListHeight(e.nativeEvent.layout.height)}
                        onContentSizeChange={(_w, h) => setContentHeight(h)}
                        alwaysBounceVertical={false}
                        overScrollMode="never"
                        contentContainerStyle={[common.listContent, common.fabClearance]}
                        ListHeaderComponent={personalHatims.length > 0 ? (
                            <View ref={guideTarget('hatim-personal')} collapsable={false} style={hatims.length > 0 && styles.personalBlock}>
                                {personalHatims.map(h => <PersonalHatimCard key={h.id} hatim={h} navigation={navigation} />)}
                            </View>
                        ) : null}
                        ListEmptyComponent={personalHatims.length > 0 ? null : (
                            <View style={common.emptyState}>
                                <Text style={common.emptyStateText}>
                                    {t('hatimScreen.empty')}
                                </Text>
                            </View>
                        )}
                    />
                </View>
            )}

            <Modal
                transparent
                visible={modalVisible}
                animationType="fade"
                onRequestClose={() => setModalVisible(false)}
            >
                {/* On small phones the form (with the iOS pickers or the keyboard up) is taller than the screen: it scrolls */}
                <KeyboardAvoidingView style={common.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                    <View style={[common.modalContent, styles.modalCard]}>
                        <ScrollView keyboardShouldPersistTaps="handled" bounces={false}>
                            <Text style={common.modalTitle}>{t('hatimScreen.createTitle')}</Text>
                            <View style={common.segmented} accessibilityRole="radiogroup" accessibilityLabel={t('hatimScreen.visibilityLabel')}>
                                {[false, true].map(priv => {
                                    const active = isPrivate === priv;
                                    return (
                                        <TouchableOpacity
                                            key={String(priv)}
                                            style={[common.segment, active && common.segmentActive]}
                                            onPress={() => setIsPrivate(priv)}
                                            accessibilityRole="radio"
                                            accessibilityState={{ selected: active }}
                                        >
                                            <Text style={[common.segmentText, active && common.segmentTextActive]} numberOfLines={1}>
                                                {t(priv ? 'hatimScreen.visibilityPrivate' : 'hatimScreen.visibilityPublic')}
                                            </Text>
                                            {active && <View style={common.segmentGilding} />}
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>
                            <TextInput
                                style={[common.input, common.mtMd]}
                                placeholder={t('hatimScreen.titlePlaceholder')}
                                placeholderTextColor={theme.textSecondary}
                                value={newTitle}
                                onChangeText={setNewTitle}
                                maxLength={HATIM_TITLE_MAX}
                            />
                            {!isPrivate && <TextInput
                                style={[common.input, common.textArea]}
                                placeholder={t('hatimScreen.descriptionPlaceholder')}
                                placeholderTextColor={theme.textSecondary}
                                value={newDesc}
                                onChangeText={setNewDesc}
                                maxLength={HATIM_DESCRIPTION_MAX}
                                multiline
                                numberOfLines={3}
                            />}

                            <View style={common.toggleRow}>
                                <Text style={styles.toggleLabel}>{t('hatimScreen.setDeadline')}</Text>
                                <ModernSwitch
                                    value={hasDeadline}
                                    onValueChange={setHasDeadline}
                                    theme={theme}
                                />
                            </View>

                            {hasDeadline && (
                                <>
                                    {Platform.OS === 'web' ? (
                                        <View style={common.mbMd}>
                                            <input
                                                type="date"
                                                style={styles.webDateInput}
                                                onChange={(e: any) => {
                                                    const val = e.target.value;
                                                    if (!val) return;
                                                    const [y, m, d] = val.split('-').map(Number);
                                                    const current = newDeadline || new Date();
                                                    current.setFullYear(y);
                                                    current.setMonth(m - 1);
                                                    current.setDate(d);
                                                    setNewDeadline(new Date(current));
                                                }}
                                                // The local day: toISOString's UTC date is a day early around midnight in Türkiye
                                                value={newDeadline ? dateKey(newDeadline) : ''}
                                                min={dateKey(new Date())}
                                            />
                                            {!isPrivate && <View style={common.row}>
                                                <select
                                                    style={styles.webSelect}
                                                    onChange={(e: any) => {
                                                        const h = Number.parseInt(e.target.value, 10);
                                                        const current = newDeadline || new Date();
                                                        current.setHours(h);
                                                        setNewDeadline(new Date(current));
                                                    }}
                                                    value={newDeadline ? newDeadline.getHours() : 0}
                                                >
                                                    {Array.from({ length: 24 }, (_, i) => (
                                                        <option key={i} value={i}>{i.toString().padStart(2, '0')}</option>
                                                    ))}
                                                </select>
                                                <Text style={common.timeSeparator}>:</Text>
                                                <select
                                                    style={styles.webSelect}
                                                    onChange={(e: any) => {
                                                        const m = Number.parseInt(e.target.value, 10);
                                                        const current = newDeadline || new Date();
                                                        current.setMinutes(m);
                                                        setNewDeadline(new Date(current));
                                                    }}
                                                    value={newDeadline ? newDeadline.getMinutes() : 0}
                                                >
                                                    {Array.from({ length: 60 }, (_, i) => (
                                                        <option key={i} value={i}>{i.toString().padStart(2, '0')}</option>
                                                    ))}
                                                </select>
                                            </View>}
                                        </View>
                                    ) : (
                                        <>
                                            <TouchableOpacity
                                                style={[common.input, styles.dateTimeButton]}
                                                onPress={() => setShowDatePicker(true)}
                                            >
                                                <Text style={{ color: newDeadline ? theme.text : theme.textSecondary }}>
                                                    {newDeadline
                                                        ? newDeadline.toLocaleString(i18n.language === 'en' ? 'en-US' : 'tr-TR', isPrivate
                                                            ? { day: 'numeric', month: 'long', year: 'numeric' }
                                                            : { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
                                                        : t(isPrivate ? 'hatimScreen.selectDate' : 'hatimScreen.selectDateTime')}
                                                </Text>
                                            </TouchableOpacity>

                                            {showDatePicker && (
                                                <DateTimePicker
                                                    value={newDeadline || new Date()}
                                                    mode="date"
                                                    display={Platform.OS === 'android' ? 'spinner' : 'default'}
                                                    onChange={onDateChange}
                                                    minimumDate={new Date()}
                                                    is24Hour={true}
                                                    locale={i18n.language === 'en' ? 'en-US' : 'tr-TR'}
                                                />
                                            )}

                                            {showTimePicker && (
                                                <DateTimePicker
                                                    value={newDeadline || new Date()}
                                                    mode="time"
                                                    display={Platform.OS === 'android' ? 'spinner' : 'default'}
                                                    onChange={onTimeChange}
                                                    is24Hour={true}
                                                    locale={i18n.language === 'en' ? 'en-US' : 'tr-TR'}
                                                />
                                            )}
                                        </>
                                    )}
                                </>
                            )}
                            {pitch !== null && (
                                <Text style={styles.pitch}>{t('threeMonths.pitchPages', { count: pitch })}</Text>
                            )}
                            <View style={common.modalButtonsRow}>
                                <TouchableOpacity
                                    style={[common.button, common.buttonMuted]}
                                    onPress={() => setModalVisible(false)}
                                >
                                    <Text style={common.text}>{t('hatimScreen.cancel')}</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[common.button, common.buttonPrimary, !newTitle.trim() && common.disabled]}
                                    onPress={handleCreate}
                                    disabled={creating || !newTitle.trim()}
                                >
                                    {creating ? (
                                        <ActivityIndicator size="small" color={theme.headerText} />
                                    ) : (
                                        <Text style={common.buttonTextPrimary}>{t('hatimScreen.create')}</Text>
                                    )}
                                </TouchableOpacity>
                            </View>
                        </ScrollView>
                    </View>
                </KeyboardAvoidingView>
            </Modal>
            <TouchableOpacity
                ref={guideTarget('hatim-new')}
                style={common.fab}
                onPress={() => setModalVisible(true)}
                accessibilityRole="button"
            >
                <Plus size={20} color={theme.featuredIcon} />
                <Text style={common.fabText}>{t('hatimScreen.newHatim')}</Text>
            </TouchableOpacity>
        </SafeAreaView>
    );
};


