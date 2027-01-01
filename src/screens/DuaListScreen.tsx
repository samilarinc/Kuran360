import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Alert, Platform, Share, StyleSheet, Pressable } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTranslation } from 'react-i18next';
import { Link2, Inbox, HandHeart, Users, Plus, Minus, X, ChevronRight, Share2, Copy } from 'lucide-react-native';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { ChecklistItem } from '@/components/ChecklistItem';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { useUserData } from '@/contexts/UserDataContext';
import { useAuth } from '@/contexts/AuthContext';
import { DuaRequest } from '@/types';
import { FONT_SIZES, SPACING, Theme, RADIUS } from '@/theme';
import { SlidingModal } from '@/components/SlidingModal';
import { guideTarget } from '@/services/guide';

declare const navigator: any;


interface DuaListScreenProps {
    onNavigate: () => void;
    navigation: any;
}

const copyTextOnWeb = async (text: string): Promise<boolean> => {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        try {
            const area = document.createElement('textarea');
            area.value = text;
            area.setAttribute('readonly', '');
            area.style.position = 'fixed';
            area.style.opacity = '0';
            document.body.appendChild(area);
            area.select();
            area.setSelectionRange(0, text.length);
            const ok = document.execCommand('copy');
            document.body.removeChild(area);
            return ok;
        } catch {
            return false;
        }
    }
};

export const DuaListScreen: React.FC<DuaListScreenProps> = ({ onNavigate, navigation }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const { user } = useAuth();
    const {
        duaList,
        duaRequests,
        addDua,
        updateDua,
        deleteDua,
        acceptDuaRequest,
        rejectDuaRequest,
        rejectAllDuaRequests,
    } = useUserData();

    const [newPerson, setNewPerson] = useState('');
    const [newTopic, setNewTopic] = useState('');
    const [showPersonalForm, setShowPersonalForm] = useState(false);
    const [showOthersForm, setShowOthersForm] = useState(false);

    const handleAddDua = (isPersonal: boolean) => {
        if (newTopic.trim() === '') {
            Alert.alert(t('duaListScreen.errorTitle'), t('duaListScreen.topicRequired'));
            return;
        }

        if (!isPersonal && newPerson.trim() === '') {
            Alert.alert(t('duaListScreen.errorTitle'), t('duaListScreen.nameRequired'));
            return;
        }

        void addDua(isPersonal ? '' : newPerson.trim(), newTopic.trim(), isPersonal);
        setNewPerson('');
        setNewTopic('');
        setShowPersonalForm(false);
        setShowOthersForm(false);
    };

    const toggleCheck = (id: string, isChecked: boolean) => {
        void updateDua(id, { isChecked: !isChecked });
    };

    const handleDeleteDua = (id: string) => {
        Alert.alert(
            t('duaListScreen.deleteTitle'),
            t('duaListScreen.deleteConfirm'),
            [
                { text: t('duaListScreen.cancel'), style: 'cancel' },
                {
                    text: t('duaListScreen.delete'),
                    style: 'destructive',
                    onPress: () => deleteDua(id),
                },
            ]
        );
    };

    const [linkOpen, setLinkOpen] = useState(false);
    const requestLink = user ? `https://kuran360.com/dua-request/${user.uid}` : null;
    const insets = useSafeAreaInsets();

    const copyRequestLink = async () => {
        if (!requestLink) return;
        // Safari can refuse the async clipboard API, so the old copy command is the fallback. If both fail the link
        // is on screen to select by hand.
        if (await copyTextOnWeb(requestLink)) {
            Alert.alert(t('duaListScreen.linkCopiedTitle'), t('duaListScreen.linkCopiedMessage'));
        } else {
            Alert.alert(t('duaListScreen.shareLinkTitle'), requestLink);
        }
    };

    const shareRequestLink = async () => {
        if (!requestLink) return;
        // A browser without a share sheet (desktop) copies instead
        if (Platform.OS === 'web' && typeof navigator.share !== 'function') {
            await copyRequestLink();
            return;
        }
        try {
            if (Platform.OS === 'web') await navigator.share({ url: requestLink });
            else await Share.share({ message: requestLink, title: t('duaListScreen.shareLinkTitle') });
        } catch {
            // Closing the share sheet counts as an error on some platforms: nothing to do
        }
    };

    // The two forms share the topic draft, so only one is open at a time
    const togglePersonalForm = () => {
        setShowPersonalForm(open => !open);
        setShowOthersForm(false);
    };
    const toggleOthersForm = () => {
        setShowOthersForm(open => !open);
        setShowPersonalForm(false);
    };


    const handleAcceptRequest = (request: DuaRequest) => {
        void acceptDuaRequest(request);
    };

    const handleRejectRequest = (request: DuaRequest) => {
        Alert.alert(
            t('duaListScreen.rejectTitle'),
            t('duaListScreen.rejectConfirm'),
            [
                { text: t('duaListScreen.giveUp'), style: 'cancel' },
                {
                    text: t('duaListScreen.reject'),
                    style: 'destructive',
                    onPress: () => rejectDuaRequest(request.id),
                },
            ]
        );
    };

    const handleRejectAll = () => {
        Alert.alert(t('duaListScreen.rejectAll'), t('duaListScreen.rejectAllConfirm', { count: duaRequests.length }), [
            { text: t('duaListScreen.giveUp'), style: 'cancel' },
            { text: t('duaListScreen.reject'), style: 'destructive', onPress: rejectAllDuaRequests },
        ]);
    };

    const personalDuas = duaList.filter(d => d.isPersonal);
    const othersDuas = duaList.filter(d => !d.isPersonal);

    const styles = useThemedStyles(createStyles);

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.duaList')}
                showBackButton={true}
                onBackPress={onNavigate}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />
            <ScrollView keepPlace="visit" style={common.content} keyboardShouldPersistTaps="handled">
                {/* The request link opens in a modal */}
                <TouchableOpacity
                    ref={guideTarget('dua-list-link')}
                    style={[common.sectionCardCompact, common.rowBetween, common.mbLg]}
                    onPress={() => (requestLink ? setLinkOpen(true) : Alert.alert(t('duaListScreen.errorTitle'), t('duaListScreen.signInToShare')))}
                    accessibilityRole="button"
                    accessibilityLabel={t('duaListScreen.shareBoxText')}
                >
                    <View style={[common.rowFill, common.gapSm]}>
                        <Link2 size={18} color={theme.primary} />
                        <Text style={common.textStrong}>{t('duaListScreen.shareBoxText')}</Text>
                    </View>
                    <ChevronRight size={18} color={theme.textSecondary} />
                </TouchableOpacity>

                {/* Pending Requests Section */}
                {duaRequests.length > 0 && (
                    <View style={common.mbXl}>
                        <View style={[common.rowGap, common.mbSm]}>
                            <Inbox size={18} color={theme.text} />
                            <Text style={[common.title, common.mb0]}>
                                {t('duaListScreen.newRequests', { count: duaRequests.length })}
                            </Text>
                            {duaRequests.length > 1 && (
                                <AppButton title={t('duaListScreen.rejectAll')} onPress={handleRejectAll} variant="ghost" size="small" />
                            )}
                        </View>
                        {duaRequests.map((request, index) => (
                            <View
                                key={request.id}
                                ref={index === 0 ? guideTarget('dua-list-requests') : undefined}
                                collapsable={index === 0 ? false : undefined}
                                style={[common.sectionCardCompact, common.mbSm]}
                            >
                                <View style={common.mbMd}>
                                    <Text style={common.textAccent}>
                                        {request.requesterName}
                                    </Text>
                                    <Text style={common.text}>
                                        {request.topic}
                                    </Text>
                                </View>
                                <View style={common.rowGap}>
                                    <AppButton
                                        title={t('duaListScreen.accept')}
                                        onPress={() => handleAcceptRequest(request)}
                                        variant="primary"
                                        size="small"
                                        style={common.flex1}
                                    />
                                    <AppButton
                                        title={t('duaListScreen.reject')}
                                        onPress={() => handleRejectRequest(request)}
                                        variant="outline"
                                        size="small"
                                        style={[common.flex1, { borderColor: theme.textSecondary }]}
                                        textStyle={{ color: theme.textSecondary }}
                                    />
                                </View>
                            </View>
                        ))}
                    </View>
                )}

                {/* Personal Duas Section */}
                <View style={common.mbXl}>
                    <View ref={guideTarget('dua-list-personal')} collapsable={false} style={[common.rowBetween, common.mbMd]}>
                        <View style={common.rowGap}>
                            <HandHeart size={18} color={theme.text} />
                            <Text style={[common.title, common.mb0]}>
                                {t('duaListScreen.personalTitle')}
                            </Text>
                            {personalDuas.length > 0 && <Text style={styles.sectionCount}>{personalDuas.length}</Text>}
                        </View>
                        <TouchableOpacity
                            style={styles.addButton}
                            onPress={togglePersonalForm}
                            accessibilityRole="button"
                            accessibilityLabel={t('duaListScreen.add')}
                            accessibilityState={{ expanded: showPersonalForm }}
                        >
                            {showPersonalForm
                                ? <Minus size={20} color={theme.headerText} />
                                : <Plus size={20} color={theme.headerText} />}
                        </TouchableOpacity>
                    </View>

                    {showPersonalForm && (
                        <View style={[common.sectionCardCompact, common.mbMd]}>
                            <TextInput
                                style={styles.input}
                                placeholder={t('duaListScreen.personalTopicPlaceholder')}
                                placeholderTextColor={theme.textSecondary}
                                value={newTopic}
                                onChangeText={setNewTopic}
                                returnKeyType="done"
                                onSubmitEditing={() => handleAddDua(true)}
                            />
                            <AppButton
                                title={t('duaListScreen.add')}
                                onPress={() => handleAddDua(true)}
                                variant="primary"
                                size="medium"
                            />
                        </View>
                    )}

                    {personalDuas.length === 0 ? (
                        <TouchableOpacity style={styles.emptyCard} onPress={togglePersonalForm} accessibilityRole="button" accessibilityLabel={t('duaListScreen.add')}>
                            <Text style={styles.emptyText}>{t('duaListScreen.noPersonalDuas')}</Text>
                        </TouchableOpacity>
                    ) : (
                        personalDuas.map(dua => (
                            <ChecklistItem
                                key={dua.id}
                                checked={dua.isChecked}
                                onToggle={() => toggleCheck(dua.id, dua.isChecked)}
                                trailing={
                                    <TouchableOpacity
                                        onPress={() => handleDeleteDua(dua.id)}
                                        style={styles.deleteButton}
                                        accessibilityRole="button"
                                        accessibilityLabel={t('duaListScreen.delete')}
                                        hitSlop={8}
                                    >
                                        <X size={18} color={theme.textSecondary} />
                                    </TouchableOpacity>
                                }
                            >
                                <Text style={[
                                    common.text,
                                    dua.isChecked && common.checkedText
                                ]}>
                                    {dua.topic}
                                </Text>
                            </ChecklistItem>
                        ))
                    )}
                </View>

                {/* Others Duas Section */}
                <View style={common.mbXl}>
                    <View ref={guideTarget('dua-list-others')} collapsable={false} style={[common.rowBetween, common.mbMd]}>
                        <View style={common.rowGap}>
                            <Users size={18} color={theme.text} />
                            <Text style={[common.title, common.mb0]}>
                                {t('duaListScreen.othersTitle')}
                            </Text>
                            {othersDuas.length > 0 && <Text style={styles.sectionCount}>{othersDuas.length}</Text>}
                        </View>
                        <TouchableOpacity
                            style={styles.addButton}
                            onPress={toggleOthersForm}
                            accessibilityRole="button"
                            accessibilityLabel={t('duaListScreen.add')}
                            accessibilityState={{ expanded: showOthersForm }}
                        >
                            {showOthersForm
                                ? <Minus size={20} color={theme.headerText} />
                                : <Plus size={20} color={theme.headerText} />}
                        </TouchableOpacity>
                    </View>

                    {showOthersForm && (
                        <View style={[common.sectionCardCompact, common.mbMd]}>
                            <TextInput
                                style={styles.input}
                                placeholder={t('duaListScreen.personPlaceholder')}
                                placeholderTextColor={theme.textSecondary}
                                value={newPerson}
                                onChangeText={setNewPerson}
                            />
                            <TextInput
                                style={styles.input}
                                placeholder={t('duaListScreen.othersTopicPlaceholder')}
                                placeholderTextColor={theme.textSecondary}
                                value={newTopic}
                                onChangeText={setNewTopic}
                                returnKeyType="done"
                                onSubmitEditing={() => handleAddDua(false)}
                            />
                            <AppButton
                                title={t('duaListScreen.add')}
                                onPress={() => handleAddDua(false)}
                                variant="primary"
                                size="medium"
                            />
                        </View>
                    )}

                    {othersDuas.length === 0 ? (
                        <TouchableOpacity style={styles.emptyCard} onPress={toggleOthersForm} accessibilityRole="button" accessibilityLabel={t('duaListScreen.add')}>
                            <Text style={styles.emptyText}>{t('duaListScreen.noOthersDuas')}</Text>
                        </TouchableOpacity>
                    ) : (
                        othersDuas.map(dua => (
                            <ChecklistItem
                                key={dua.id}
                                checked={dua.isChecked}
                                onToggle={() => toggleCheck(dua.id, dua.isChecked)}
                                trailing={
                                    <TouchableOpacity
                                        onPress={() => handleDeleteDua(dua.id)}
                                        style={styles.deleteButton}
                                        accessibilityRole="button"
                                        accessibilityLabel={t('duaListScreen.delete')}
                                        hitSlop={8}
                                    >
                                        <X size={18} color={theme.textSecondary} />
                                    </TouchableOpacity>
                                }
                            >
                                <View style={common.flex1}>
                                    <Text style={styles.duaPerson}>
                                        {dua.person}
                                    </Text>
                                    <Text style={[
                                        common.text,
                                        dua.isChecked && common.checkedText
                                    ]}>
                                        {dua.topic}
                                    </Text>
                                </View>
                            </ChecklistItem>
                        ))
                    )}
                </View>
            </ScrollView>
            <SlidingModal visible={linkOpen} onRequestClose={() => setLinkOpen(false)}>
                <View style={common.sheetOverlay}>
                    <Pressable style={StyleSheet.absoluteFill} onPress={() => setLinkOpen(false)} accessibilityLabel={t('duaListScreen.ok')} />
                    <View style={[common.sheetContainer, { paddingBottom: SPACING.lg + insets.bottom }]}>
                        <View style={common.sheetHandle} />
                        <View style={common.pickerHeader}>
                            <Text style={common.pickerHeaderTitle}>{t('duaListScreen.shareLinkTitle')}</Text>
                            <TouchableOpacity onPress={() => setLinkOpen(false)} style={common.pickerCloseButton} accessibilityLabel={t('duaListScreen.ok')}>
                                <Text style={common.pickerCloseButtonText}>✕</Text>
                            </TouchableOpacity>
                        </View>
                        <View style={styles.sheetBody}>
                            <View style={styles.linkBox}>
                                <Link2 size={18} color={theme.primary} />
                                <Text selectable style={styles.linkText}>{requestLink}</Text>
                            </View>
                            <AppButton
                                title={t('common.share')}
                                onPress={shareRequestLink}
                                variant="primary"
                                size="large"
                                icon={<Share2 size={18} color={theme.headerText} />}
                            />
                            {Platform.OS === 'web' && (
                                <AppButton
                                    title={t('duaListScreen.copy')}
                                    onPress={copyRequestLink}
                                    variant="outline"
                                    size="large"
                                    icon={<Copy size={18} color={theme.primary} />}
                                />
                            )}
                        </View>
                    </View>
                </View>
            </SlidingModal>
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => {

    return StyleSheet.create({
        addButton: {
            width: 36,
            height: 36,
            borderRadius: 18,
            justifyContent: 'center',
            alignItems: 'center',
            backgroundColor: theme.primary,
        },
        sheetBody: {
            paddingHorizontal: SPACING.lg,
            paddingTop: SPACING.sm,
            gap: SPACING.md,
        },
        linkBox: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACING.sm,
            backgroundColor: theme.background,
            borderWidth: 1,
            borderColor: theme.border,
            borderRadius: RADIUS.md,
            padding: SPACING.md,
        },
        linkText: {
            flex: 1,
            fontSize: FONT_SIZES.small,
            color: theme.text,
        },
        input: {
            ...common.input,
            borderRadius: RADIUS.sm,
            marginBottom: SPACING.sm,
            backgroundColor: theme.background,
            fontSize: FONT_SIZES.medium,
        },
        emptyCard: {
            borderWidth: 1,
            borderStyle: 'dashed',
            borderColor: theme.border,
            borderRadius: RADIUS.md,
            paddingHorizontal: SPACING.md,
        },
        emptyText: {
            ...common.emptyStateText,
            marginVertical: SPACING.lg,
        },
        sectionCount: {
            fontSize: FONT_SIZES.small,
            fontWeight: '600',
            color: theme.textSecondary,
        },
        duaPerson: {
            fontSize: FONT_SIZES.large,
            fontWeight: 'bold',
            marginBottom: 2,
            color: theme.primary,
        },
        deleteButton: {
            padding: SPACING.sm,
        },
    });
};
