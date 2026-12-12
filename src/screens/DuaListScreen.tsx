import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Alert, Platform, Share, StyleSheet, Modal } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTranslation } from 'react-i18next';
import { Link2, Inbox, HandHeart, Users, Plus, Minus, X } from 'lucide-react-native';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { ChecklistItem } from '@/components/ChecklistItem';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { useUserData } from '@/contexts/UserDataContext';
import { useAuth } from '@/contexts/AuthContext';
import { DuaRequest } from '@/types';
import { FONT_SIZES, SPACING, Theme, RADIUS } from '@/theme';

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
        rejectDuaRequest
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

        addDua(isPersonal ? '' : newPerson.trim(), newTopic.trim(), isPersonal);
        setNewPerson('');
        setNewTopic('');
        setShowPersonalForm(false);
        setShowOthersForm(false);
    };

    const toggleCheck = (id: string, isChecked: boolean) => {
        updateDua(id, { isChecked: !isChecked });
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

    // Last resort when nothing could copy the link: show it in a field whose text can be selected by hand
    const [manualLink, setManualLink] = useState<string | null>(null);
    const showLink = (link: string) => setManualLink(link);

    const copyRequestLink = async () => {
        if (!user) {
            Alert.alert(t('duaListScreen.errorTitle'), t('duaListScreen.signInToShare'));
            return;
        }
        const link = `https://kuran360.com/dua-request/${user.uid}`;

        if (Platform.OS === 'web') {
            // Safari can refuse the async clipboard API, so fall back to the old copy command, then the share sheet
            const copied = await copyTextOnWeb(link);
            if (copied) {
                Alert.alert(t('duaListScreen.linkCopiedTitle'), t('duaListScreen.linkCopiedMessage'));
                return;
            }
            if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                try {
                    await navigator.share({ url: link });
                    return;
                } catch (error) {
                    if ((error as Error)?.name === 'AbortError') return;
                }
            }
            showLink(link);
            return;
        }
        // The text in a native alert can't be selected, so hand the link to the share sheet (which can copy it)
        try {
            await Share.share({ message: link, title: t('duaListScreen.shareLinkTitle') });
        } catch {
            showLink(link);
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
        acceptDuaRequest(request);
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
            <ScrollView style={common.content} keyboardShouldPersistTaps="handled">
                {/* Compact Request Link Section */}
                <View style={[common.sectionCardCompact, common.rowBetween, common.mbLg]}>
                    <View style={[common.rowFill, common.gapSm]}>
                        <Link2 size={16} color={theme.text} />
                        <Text style={common.textStrong}>{t('duaListScreen.shareBoxText')}</Text>
                    </View>
                    <AppButton
                        title={Platform.OS === 'web' ? t('duaListScreen.copy') : t('common.share')}
                        onPress={copyRequestLink}
                        variant="primary"
                        size="small"
                    />
                </View>

                {/* Pending Requests Section */}
                {duaRequests.length > 0 && (
                    <View style={common.mbXl}>
                        <View style={[common.rowGap, common.mbSm]}>
                            <Inbox size={18} color={theme.text} />
                            <Text style={[common.title, common.mb0]}>
                                {t('duaListScreen.newRequests', { count: duaRequests.length })}
                            </Text>
                        </View>
                        {duaRequests.map(request => (
                            <View
                                key={request.id}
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
                    <View style={[common.rowBetween, common.mbMd]}>
                        <View style={common.rowGap}>
                            <HandHeart size={18} color={theme.text} />
                            <Text style={[common.title, common.mb0]}>
                                {t('duaListScreen.personalTitle')}
                            </Text>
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
                        <Text style={styles.emptyText}>
                            {t('duaListScreen.noPersonalDuas')}
                        </Text>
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
                    <View style={[common.rowBetween, common.mbMd]}>
                        <View style={common.rowGap}>
                            <Users size={18} color={theme.text} />
                            <Text style={[common.title, common.mb0]}>
                                {t('duaListScreen.othersTitle')}
                            </Text>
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
                        <Text style={styles.emptyText}>
                            {t('duaListScreen.noOthersDuas')}
                        </Text>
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
            <Modal transparent visible={manualLink !== null} animationType="fade" onRequestClose={() => setManualLink(null)}>
                <View style={common.modalOverlay}>
                    <View style={[common.modalContainerCentered, styles.linkModal]}>
                        <Text style={common.modalTitle}>{t('duaListScreen.shareLinkTitle')}</Text>
                        <TextInput
                            style={styles.input}
                            value={manualLink ?? ''}
                            editable={Platform.OS === 'web'}
                            showSoftInputOnFocus={false}
                            selectTextOnFocus
                            multiline
                            autoFocus
                            accessibilityLabel={t('duaListScreen.shareLinkTitle')}
                        />
                        <AppButton title={t('duaListScreen.ok')} onPress={() => setManualLink(null)} />
                    </View>
                </View>
            </Modal>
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
        linkModal: {
            padding: SPACING.lg,
        },
        input: {
            ...common.input,
            borderRadius: RADIUS.sm,
            marginBottom: SPACING.sm,
            backgroundColor: theme.background,
            fontSize: FONT_SIZES.medium,
        },
        emptyText: {
            ...common.emptyStateText,
            marginVertical: SPACING.lg,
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
