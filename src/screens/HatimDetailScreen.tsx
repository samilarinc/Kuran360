import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, Alert, useWindowDimensions, Platform } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';
import { HatimService, HatimError, canManageHatim } from '@/services/HatimService';
import { Hatim, HatimPart } from '@/types';
import { SPACING } from '@/theme';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { LoadingView } from '@/components/LoadingView';
import { HatimStatsCard } from '@/components/HatimStatsCard';
import { HatimPartsGrid } from '@/components/HatimPartsGrid';
import { PartActionModal } from '@/components/PartActionModal';
import { HatimEditModal } from '@/components/HatimEditModal';
import { blockUser, reportContent } from '@/services/moderation';
import { guideTarget } from '@/services/guide';

interface HatimDetailScreenProps {
    navigation: any;
    route: { params: { hatimId: string } };
}

export const HatimDetailScreen: React.FC<HatimDetailScreenProps> = ({ navigation, route }) => {
    const { width } = useWindowDimensions();
    const { hatimId } = route.params;
    const { t, i18n } = useTranslation();
    const { user, userProfile } = useAuth();
    const [hatim, setHatim] = useState<Hatim | null>(null);
    const [loading, setLoading] = useState(true);
    const [actionLoading, setActionLoading] = useState<number | null>(null);
    const [selectedPart, setSelectedPart] = useState<HatimPart | null>(null);
    const [partModalVisible, setPartModalVisible] = useState(false);
    const [localPages, setLocalPages] = useState<number>(0);
    const [editModalVisible, setEditModalVisible] = useState(false);
    const [editTitle, setEditTitle] = useState('');
    const [editDesc, setEditDesc] = useState('');
    const [editDeadline, setEditDeadline] = useState<Date | null>(null);
    const [showDatePicker, setShowDatePicker] = useState(false);
    const [showTimePicker, setShowTimePicker] = useState(false);
    const [isUpdating, setIsUpdating] = useState(false);
    const [hasDeadline, setHasDeadline] = useState(false);
    const [editIsPrivate, setEditIsPrivate] = useState(false);
    const [editIsLocked, setEditIsLocked] = useState(false);
    const [timeLeft, setTimeLeft] = useState<string>('');
    const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    // The page count typed in the part dialog, waiting for its debounced save
    const pendingSave = useRef<{ partNumber: number; pages: number } | null>(null);
    const styles = useTheme().common;

    // Responsive grid calculations
    const containerPadding = SPACING.lg * 2;
    const scrollbarBuffer = width > 1000 ? 20 : 0; // Account for scrollbar on desktop
    const availableWidth = Math.min(width, 1200) - containerPadding - scrollbarBuffer; // Max width reduced for better focus
    const numColumns = width < 450 ? 2 : width < 768 ? 4 : width < 1024 ? 6 : 8;
    const partItemWidth = Math.floor((availableWidth / numColumns) - SPACING.md);

    // Responsive font sizes
    const numberFontSize = width < 450 ? 22 : 28;
    const claimantFontSize = width < 450 ? 12 : 14;

    // Only the first load shows the spinner: a refresh after an action keeps the grid and its scroll place
    const fetchHatim = useCallback(async () => {
        try {
            const data = await HatimService.getHatimById(hatimId);
            setHatim(data);
            // The open part dialog follows the fresh data (a page count reaching the end completes the part)
            if (data) setSelectedPart(prev => (prev && data.parts.find(p => p.partNumber === prev.partNumber)) || prev);
        } catch (error) {
            console.error('Error fetching hatim detail:', error);
            Alert.alert(t('hatimDetailScreen.loadErrorTitle'), t('hatimDetailScreen.loadErrorMessage'));
        } finally {
            setLoading(false);
        }
    }, [hatimId, t]);

    useEffect(() => {
        void fetchHatim();
    }, [fetchHatim]);

    // Waits for the profile: the name in the sign-in may be an older one
    const profileName = userProfile?.displayName;
    useEffect(() => {
        if (!user || !hatimId || !profileName) return;
        HatimService.syncUserName(hatimId, user.uid, profileName)
            .catch(error => console.warn('Could not sync name on hatim:', error));
    }, [hatimId, user, profileName]);

    const calculateTimeLeft = useCallback(() => {
        if (!hatim?.deadline) return;
        const now = Date.now();
        const difference = hatim.deadline - now;

        if (difference <= 0) {
            setTimeLeft(t('hatimDetailScreen.timeUp'));
            return;
        }

        const days = Math.floor(difference / (1000 * 60 * 60 * 24));
        const hours = Math.floor((difference / (1000 * 60 * 60)) % 24);
        const minutes = Math.floor((difference / 1000 / 60) % 60);

        let res = '';
        if (days > 0) res += t('hatimDetailScreen.days', { count: days });
        if (hours > 0) res += t('hatimDetailScreen.hours', { count: hours });
        res += t('hatimDetailScreen.minutes', { count: minutes });
        setTimeLeft(res);
    }, [hatim?.deadline, t]);

    useEffect(() => {
        calculateTimeLeft();
        const timer = setInterval(calculateTimeLeft, 60000); // Update every minute
        return () => clearInterval(timer);
    }, [calculateTimeLeft]);

    /** Writes the page count still waiting for its debounced save, right away */
    const flushPendingSave = useCallback(async () => {
        if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
        saveTimeoutRef.current = null;
        const pending = pendingSave.current;
        pendingSave.current = null;
        if (!pending || !user) return false;
        try {
            await HatimService.updatePartProgress(hatimId, pending.partNumber, user.uid, pending.pages);
        } catch (error) {
            console.error('Error saving progress:', error);
        }
        return true;
    }, [hatimId, user]);

    // Leaving the screen within the debounce still saves the pages typed
    const flushRef = useRef(flushPendingSave);
    flushRef.current = flushPendingSave;
    useEffect(() => () => { void flushRef.current(); }, []);

    const errorText = (error: unknown) =>
        error instanceof HatimError ? t(error.message) : t('hatimDetailScreen.updateErrorMessage');

    const handlePartPress = (part: HatimPart) => {
        if (hatim?.isLocked) {
            Alert.alert(t('hatimDetailScreen.lockedTitle'), t('hatimDetailScreen.lockedMessage'));
            return;
        }
        setSelectedPart(part);
        setLocalPages(part.pagesRead || 0);
        setPartModalVisible(true);
    };

    const handleClaim = async () => {
        if (!user || !hatim || !selectedPart) return;
        try {
            setActionLoading(selectedPart.partNumber);
            await flushPendingSave();
            await HatimService.claimPart(hatimId, selectedPart.partNumber, user.uid, userProfile?.displayName || user.displayName || t('profileScreen.defaultUserName'));
            setPartModalVisible(false);
            await fetchHatim();
        } catch (error) {
            Alert.alert(t('hatimDetailScreen.loadErrorTitle'), errorText(error));
        } finally {
            setActionLoading(null);
        }
    };

    const handleUnclaim = async () => {
        if (!user || !hatim || !selectedPart) return;
        try {
            setActionLoading(selectedPart.partNumber);
            await flushPendingSave();
            await HatimService.unclaimPart(hatimId, selectedPart.partNumber, user.uid);
            setPartModalVisible(false);
            await fetchHatim();
        } catch (error) {
            Alert.alert(t('hatimDetailScreen.loadErrorTitle'), errorText(error));
        } finally {
            setActionLoading(null);
        }
    };

    const handleToggleCompletion = async () => {
        if (!user || !hatim || !selectedPart) return;
        try {
            setActionLoading(selectedPart.partNumber);
            const newCompleted = !selectedPart.isCompleted;
            const totalPages = selectedPart.totalPages || 20;
            // A page count still waiting would land after this and undo it
            await flushPendingSave();

            await HatimService.togglePartCompletion(hatimId, selectedPart.partNumber, user.uid, newCompleted);

            if (newCompleted) {
                await HatimService.updatePartProgress(hatimId, selectedPart.partNumber, user.uid, totalPages);
            }

            setPartModalVisible(false);
            await fetchHatim();
        } catch (error) {
            Alert.alert(t('hatimDetailScreen.loadErrorTitle'), errorText(error));
        } finally {
            setActionLoading(null);
        }
    };

    const handleUpdatePages = (pages: number) => {
        if (!user || !hatim || !selectedPart) return;
        const total = selectedPart.totalPages || 20;
        const validatedPages = Math.max(0, Math.min(total, pages));

        setLocalPages(validatedPages);

        // Another part's count still waiting is saved now, not dropped
        if (pendingSave.current && pendingSave.current.partNumber !== selectedPart.partNumber) void flushPendingSave();
        if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
        pendingSave.current = { partNumber: selectedPart.partNumber, pages: validatedPages };
        saveTimeoutRef.current = setTimeout(async () => {
            if (await flushPendingSave()) void fetchHatim();
        }, 2000);
    };

    const closePartModal = async () => {
        setPartModalVisible(false);
        if (await flushPendingSave()) void fetchHatim();
    };

    const openEditModal = () => {
        if (!hatim) return;
        setEditTitle(hatim.title);
        setEditDesc(hatim.description || '');
        setEditDeadline(hatim.deadline ? new Date(hatim.deadline) : null);
        setHasDeadline(!!hatim.deadline);
        setEditIsPrivate(hatim.isPrivate || false);
        setEditIsLocked(hatim.isLocked || false);
        setEditModalVisible(true);
    };

    const handleUpdateHatim = async () => {
        if (!hatim || !editTitle.trim()) return;
        try {
            setIsUpdating(true);
            await HatimService.updateHatim(hatimId, {
                title: editTitle,
                description: editDesc,
                deadline: hasDeadline && editDeadline ? editDeadline.getTime() : null,
                isPrivate: editIsPrivate,
                isLocked: editIsLocked
            });
            setEditModalVisible(false);
            await fetchHatim();
        } catch (error: any) {
            Alert.alert(t('hatimDetailScreen.loadErrorTitle'), t('hatimDetailScreen.updateErrorMessage'));
        } finally {
            setIsUpdating(false);
        }
    };

    const onDateChange = (_event: any, selectedDate?: Date) => {
        setShowDatePicker(Platform.OS === 'ios');
        if (selectedDate) {
            const currentDeadline = editDeadline || new Date();
            currentDeadline.setFullYear(selectedDate.getFullYear());
            currentDeadline.setMonth(selectedDate.getMonth());
            currentDeadline.setDate(selectedDate.getDate());
            setEditDeadline(new Date(currentDeadline));
            if (Platform.OS !== 'ios') setShowTimePicker(true);
        }
    };

    const onTimeChange = (_event: any, selectedTime?: Date) => {
        setShowTimePicker(Platform.OS === 'ios');
        if (selectedTime) {
            const currentDeadline = editDeadline || new Date();
            currentDeadline.setHours(selectedTime.getHours());
            currentDeadline.setMinutes(selectedTime.getMinutes());
            setEditDeadline(new Date(currentDeadline));
        }
    };

    const handleDeleteHatim = async () => {
        Alert.alert(
            t('hatimDetailScreen.deleteTitle'),
            t('hatimDetailScreen.deleteMessage'),
            [
                { text: t('hatimDetailScreen.cancel'), style: 'cancel' },
                {
                    text: t('hatimDetailScreen.delete'),
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            setIsUpdating(true);
                            await HatimService.deleteHatim(hatimId);
                            setEditModalVisible(false);
                            navigation.goBack();
                        } catch (error) {
                            Alert.alert(t('hatimDetailScreen.loadErrorTitle'), t('hatimDetailScreen.deleteErrorMessage'));
                            setIsUpdating(false);
                        }
                    }
                }
            ]
        );
    };

    // Report the hatim or block its creator (App Store guideline 1.2); not offered on your own hatims
    const report = async () => {
        if (!hatim) return;
        try {
            await reportContent({ type: 'hatim', id: hatim.id, ownerId: hatim.creatorId, title: hatim.title });
            Alert.alert(t('moderation.reportedTitle'), t('moderation.reportedMessage'));
        } catch (error) {
            console.error('Error reporting hatim:', error);
            Alert.alert(t('hatimDetailScreen.loadErrorTitle'), t('moderation.reportError'));
        }
    };

    const block = async () => {
        if (!hatim) return;
        await blockUser(hatim.creatorId);
        navigation.goBack();
    };

    const openReportMenu = () => {
        Alert.alert(t('moderation.menuTitle'), t('moderation.menuMessage'), [
            { text: t('moderation.report'), onPress: report },
            { text: t('moderation.block', { name: hatim?.creatorName ?? '' }), style: 'destructive', onPress: block },
            { text: t('hatimDetailScreen.cancel'), style: 'cancel' },
        ]);
    };

    if (loading) {
        return (
            <SafeAreaView edges={['left', 'right']} style={styles.container}>
                <AppHeader title={t('screenTitles.hatim')} showBackButton={true} onBackPress={() => navigation.goBack()} />
                <LoadingView />
            </SafeAreaView>
        );
    }

    if (!hatim) {
        return (
            <SafeAreaView edges={['left', 'right']} style={styles.container}>
                <AppHeader title={t('screenTitles.hatim')} showBackButton={true} onBackPress={() => navigation.goBack()} />
                <View style={styles.centerFill}>
                    <Text style={styles.text}>{t('hatimDetailScreen.notFound')}</Text>
                    <AppButton
                        title={t('hatimDetailScreen.goBack')}
                        onPress={() => navigation.goBack()}
                        variant="ghost"
                    />
                </View>
            </SafeAreaView>
        );
    }

    const completedCount = hatim.parts.filter(p => p.isCompleted).length;
    const claimedCount = hatim.parts.filter(p => p.claimedById).length;

    const formatDate = (timestamp: number) => {
        const date = new Date(timestamp);
        return date.toLocaleDateString(i18n.language === 'en' ? 'en-US' : 'tr-TR', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        });
    };

    return (
        <SafeAreaView edges={['left', 'right']} style={styles.container}>
            <AppHeader
                title={hatim.title}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />

            <ScrollView keepPlace="visit" contentContainerStyle={{ padding: SPACING.lg }}>
                <View ref={guideTarget('hatim-detail-stats')} collapsable={false}>
                    <HatimStatsCard
                        hatim={hatim}
                        completedCount={completedCount}
                        claimedCount={claimedCount}
                        timeLeft={timeLeft}
                        formattedDeadline={hatim.deadline ? formatDate(hatim.deadline) : null}
                    />
                </View>

                {(canManageHatim(hatim, user?.uid) || hatim.creatorId !== user?.uid) && (
                    <View style={[styles.actionButtonRow, { justifyContent: 'flex-end', marginBottom: SPACING.md }]}>
                        {canManageHatim(hatim, user?.uid) && (
                            <AppButton
                                title={t('hatimDetailScreen.edit')}
                                onPress={openEditModal}
                                variant="outline"
                                shape="pill"
                                size="small"
                            />
                        )}
                        {hatim.creatorId !== user?.uid && (
                            <AppButton
                                title={t('moderation.report')}
                                onPress={openReportMenu}
                                variant="ghost"
                                shape="pill"
                                size="small"
                            />
                        )}
                    </View>
                )}

                <HatimPartsGrid
                    parts={hatim.parts}
                    availableWidth={availableWidth}
                    numColumns={numColumns}
                    partItemWidth={partItemWidth}
                    numberFontSize={numberFontSize}
                    claimantFontSize={claimantFontSize}
                    currentUserId={user?.uid}
                    currentUserDisplayName={userProfile?.displayName || user?.displayName}
                    actionLoading={actionLoading}
                    onPartPress={handlePartPress}
                />
            </ScrollView>

            <PartActionModal
                visible={partModalVisible}
                hatim={hatim}
                part={selectedPart}
                currentUserId={user?.uid}
                currentUserDisplayName={userProfile?.displayName || user?.displayName}
                actionLoading={actionLoading}
                localPages={localPages}
                onClose={closePartModal}
                onUpdatePages={handleUpdatePages}
                onToggleCompletion={handleToggleCompletion}
                onClaim={handleClaim}
                onUnclaim={handleUnclaim}
            />

            <HatimEditModal
                visible={editModalVisible}
                title={editTitle}
                description={editDesc}
                hasDeadline={hasDeadline}
                deadline={editDeadline}
                isPrivate={editIsPrivate}
                isLocked={editIsLocked}
                isUpdating={isUpdating}
                showDatePicker={showDatePicker}
                showTimePicker={showTimePicker}
                onChangeTitle={setEditTitle}
                onChangeDescription={setEditDesc}
                onToggleHasDeadline={setHasDeadline}
                onChangeDeadline={setEditDeadline}
                onTogglePrivate={setEditIsPrivate}
                onToggleLocked={setEditIsLocked}
                onRequestDatePicker={() => setShowDatePicker(true)}
                onDateChange={onDateChange}
                onTimeChange={onTimeChange}
                onClose={() => setEditModalVisible(false)}
                onUpdate={handleUpdateHatim}
                onDelete={handleDeleteHatim}
            />
        </SafeAreaView>
    );
};
