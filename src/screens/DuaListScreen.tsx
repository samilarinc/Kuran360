import React, { useState } from 'react';
import { Alert, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, EllipsisVertical, HandHeart, Link2, Plus } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { DuaLinkSheet } from '@/components/DuaLinkSheet';
import { DuaPrayer } from '@/components/DuaPrayer';
import { DuaDraft, DuaSheet } from '@/components/DuaSheet';
import { DuaStar } from '@/components/DuaStar';
import { RuledHeading } from '@/components/RuledHeading';
import { ScrollView } from '@/components/Scrollable';
import { TRANSLATION_FONT_FAMILY_SEMIBOLD } from '@/constants/fonts';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useUserData } from '@/contexts/UserDataContext';
import { keepNativeContextMenu } from '@/navigation/webLinks';
import { guideTarget } from '@/services/guide';
import { FONT_SIZES, RADIUS, SPACING, Theme, TOUCH } from '@/theme';
import { DuaItem, DuaRequest } from '@/types';
import { groupDuas } from '@/utils/duaList';

interface DuaListScreenProps {
    onNavigate: () => void;
    navigation: any;
}

/** The dua open in the sheet; without an id the sheet adds one */
interface SheetState {
    id?: string;
    draft?: DuaDraft;
}

export const DuaListScreen: React.FC<DuaListScreenProps> = ({ onNavigate, navigation }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { user } = useAuth();
    const {
        duaList,
        duaRequests,
        addDua,
        updateDua,
        deleteDua,
        restartDuas,
        acceptDuaRequest,
        rejectDuaRequest,
        rejectAllDuaRequests,
        loading,
    } = useUserData();

    const [requestsOpen, setRequestsOpen] = useState(false);
    const [linkOpen, setLinkOpen] = useState(false);
    const [praying, setPraying] = useState(false);
    const [sheetOpen, setSheetOpen] = useState(false);
    // Kept while the sheet slides away, so its title doesn't change on the way
    const [sheet, setSheet] = useState<SheetState>({});

    const groups = groupDuas(duaList);
    const people = groups.flatMap(group => group.person || []);
    const nameOf = (person: string | null) => (person === null ? t('duaListScreen.myself') : person || t('duaListScreen.others'));
    const ordered = groups.flatMap(group => group.duas.map(dua => ({ ...dua, person: nameOf(group.person) })));
    const firstWaiting = ordered.findIndex(dua => !dua.isChecked);
    const allSaid = ordered.length > 0 && firstWaiting === -1;

    const requestLink = user ? `https://kuran360.com/dua-request/${user.uid}` : null;

    const openSheet = (next: SheetState) => {
        if (!user) {
            Alert.alert(t('common.error'), t('duaListScreen.signInToAdd'));
            return;
        }
        setSheet(next);
        setSheetOpen(true);
    };

    const editDua = (person: string | null, { id, topic, isPersonal }: DuaItem) =>
        openSheet({ id, draft: { person: person ?? '', topic, isPersonal } });

    /** On the web a right click on a dua opens what its three dots open */
    const rightClickProps = (edit: () => void) => (Platform.OS === 'web' ? {
        onContextMenu: (event: any) => {
            if (keepNativeContextMenu(event.nativeEvent)) return;
            event.preventDefault();
            edit();
        },
    } as object : {});

    const openLink = () => {
        if (requestLink) setLinkOpen(true);
        else Alert.alert(t('common.error'), t('duaListScreen.signInToShare'));
    };

    const saveDua = ({ person, topic, isPersonal }: DuaDraft) => {
        if (sheet.id) void updateDua(sheet.id, { person, topic, isPersonal });
        else void addDua(person, topic, isPersonal);
    };

    const confirmDelete = () => {
        const { id } = sheet;
        if (!id) return;
        Alert.alert(t('common.delete'), t('duaListScreen.deleteConfirm'), [
            { text: t('common.cancel'), style: 'cancel' },
            {
                text: t('common.delete'),
                style: 'destructive',
                onPress: () => {
                    setSheetOpen(false);
                    void deleteDua(id);
                },
            },
        ]);
    };

    const markSaid = (id: string) => {
        if (!duaList.find(dua => dua.id === id)?.isChecked) void updateDua(id, { isChecked: true });
    };

    const confirmReject = (request: DuaRequest) => {
        Alert.alert(t('duaListScreen.reject'), t('duaListScreen.rejectConfirm'), [
            { text: t('duaListScreen.giveUp'), style: 'cancel' },
            { text: t('duaListScreen.reject'), style: 'destructive', onPress: () => rejectDuaRequest(request.id) },
        ]);
    };

    const confirmRejectAll = () => {
        Alert.alert(t('duaListScreen.rejectAll'), t('duaListScreen.rejectAllConfirm', { count: duaRequests.length }), [
            { text: t('duaListScreen.giveUp'), style: 'cancel' },
            { text: t('duaListScreen.reject'), style: 'destructive', onPress: rejectAllDuaRequests },
        ]);
    };

    const RequestsChevron = requestsOpen ? ChevronDown : ChevronRight;

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.duaList')}
                showBackButton={true}
                onBackPress={onNavigate}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />
            <ScrollView style={common.flex1} contentContainerStyle={styles.list} keepPlace="visit">
                {duaRequests.length > 0 && (
                    <View ref={guideTarget('dua-list-requests')} collapsable={false}>
                        <TouchableOpacity
                            style={[styles.wideRow, styles.requestsRow]}
                            onPress={() => setRequestsOpen(open => !open)}
                            accessibilityRole="button"
                            accessibilityState={{ expanded: requestsOpen }}
                        >
                            <Text style={styles.wideRowText}>{t('duaListScreen.newRequests', { count: duaRequests.length })}</Text>
                            <RequestsChevron size={20} color={theme.iconPrimary} />
                        </TouchableOpacity>
                        {requestsOpen && duaRequests.map(request => (
                            <View key={request.id} style={styles.request}>
                                <Text style={styles.requester}>{request.requesterName}</Text>
                                <Text style={common.text}>{request.topic}</Text>
                                <View style={[common.rowGap, common.mtSm]}>
                                    <AppButton title={t('duaListScreen.accept')} onPress={() => { void acceptDuaRequest(request); }} />
                                    <AppButton title={t('duaListScreen.reject')} onPress={() => confirmReject(request)} variant="ghost" />
                                </View>
                            </View>
                        ))}
                        {requestsOpen && duaRequests.length > 1 && (
                            <AppButton title={t('duaListScreen.rejectAll')} onPress={confirmRejectAll} variant="ghost" style={styles.rejectAll} />
                        )}
                    </View>
                )}

                {ordered.length === 0 && !loading && (
                    <View style={styles.empty}>
                        <DuaStar gilded={false} />
                        <Text style={common.emptyStateText}>{t('duaListScreen.empty')}</Text>
                    </View>
                )}

                {groups.map(group => (
                    <View key={group.person === null ? 'own' : `person:${group.person}`}>
                        <RuledHeading title={nameOf(group.person)} align="start" />
                        {group.duas.map(dua => (
                            <View key={dua.id} style={common.rowBetween} {...rightClickProps(() => editDua(group.person, dua))}>
                                <TouchableOpacity
                                    style={styles.dua}
                                    onPress={() => { void updateDua(dua.id, { isChecked: !dua.isChecked }); }}
                                    accessibilityRole="checkbox"
                                    accessibilityState={{ checked: dua.isChecked }}
                                >
                                    <DuaStar gilded={dua.isChecked} />
                                    <Text style={[common.text, common.flex1, dua.isChecked && styles.said]}>{dua.topic}</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={styles.more}
                                    onPress={() => editDua(group.person, dua)}
                                    accessibilityRole="button"
                                    accessibilityLabel={t('duaListScreen.editDua')}
                                >
                                    <EllipsisVertical size={20} color={theme.textSecondary} />
                                </TouchableOpacity>
                            </View>
                        ))}
                    </View>
                ))}

                <TouchableOpacity ref={guideTarget('dua-list-link')} style={[styles.wideRow, styles.linkRow]} onPress={openLink} accessibilityRole="button">
                    <Link2 size={20} color={theme.iconPrimary} />
                    <Text style={styles.wideRowText}>{t('duaListScreen.collectRequests')}</Text>
                    <ChevronRight size={20} color={theme.iconPrimary} />
                </TouchableOpacity>
            </ScrollView>

            <View style={styles.footer}>
                <View style={styles.footerRow}>
                    {ordered.length > 0 && (
                        <View ref={guideTarget('dua-list-pray')} collapsable={false} style={common.flex1}>
                            {allSaid ? (
                                <AppButton title={t('duaListScreen.restart')} onPress={() => { void restartDuas(); }} style={styles.footerButton} />
                            ) : (
                                <AppButton
                                    title={t('duaListScreen.pray')}
                                    onPress={() => setPraying(true)}
                                    icon={<HandHeart size={20} color={theme.headerText} />}
                                    style={styles.footerButton}
                                />
                            )}
                        </View>
                    )}
                    <View ref={guideTarget('dua-list-add')} collapsable={false} style={ordered.length === 0 && common.flex1}>
                        <AppButton
                            title={t(ordered.length === 0 ? 'duaListScreen.addDua' : 'duaListScreen.add')}
                            onPress={() => openSheet({})}
                            variant={ordered.length === 0 ? 'primary' : 'ghost'}
                            icon={<Plus size={20} color={ordered.length === 0 ? theme.headerText : theme.primary} />}
                            style={styles.footerButton}
                        />
                    </View>
                </View>
            </View>

            <DuaSheet
                visible={sheetOpen}
                dua={sheet.draft}
                people={people}
                onSave={saveDua}
                onDelete={confirmDelete}
                onClose={() => setSheetOpen(false)}
            />
            <DuaLinkSheet visible={linkOpen} requestLink={requestLink} onClose={() => setLinkOpen(false)} />
            {praying && <DuaPrayer duas={ordered} start={Math.max(0, firstWaiting)} onSaid={markSaid} onClose={() => setPraying(false)} />}
        </SafeAreaView>
    );
};

const PAGE_MAX_WIDTH = 720;

const createStyles = (theme: Theme) => StyleSheet.create({
    list: {
        width: '100%',
        maxWidth: PAGE_MAX_WIDTH,
        alignSelf: 'center',
        padding: SPACING.md,
        paddingTop: SPACING.xs,
    },
    wideRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.md,
        minHeight: TOUCH.min,
        paddingVertical: SPACING.sm,
    },
    wideRowText: {
        flex: 1,
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        color: theme.iconPrimary,
    },
    requestsRow: {
        borderTopWidth: 1,
        borderBottomWidth: 1,
        borderColor: theme.accent,
    },
    request: {
        paddingVertical: SPACING.md,
        borderBottomWidth: 1,
        borderBottomColor: theme.border,
    },
    requester: {
        fontFamily: TRANSLATION_FONT_FAMILY_SEMIBOLD,
        fontSize: 18,
        color: theme.iconPrimary,
    },
    rejectAll: {
        alignSelf: 'flex-start',
        minHeight: TOUCH.min,
    },
    empty: {
        alignItems: 'center',
        paddingVertical: SPACING.xl * 2,
    },
    dua: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.md,
        minHeight: TOUCH.min,
        paddingVertical: SPACING.sm,
    },
    said: {
        color: theme.textSecondary,
    },
    more: {
        width: TOUCH.min,
        height: TOUCH.min,
        alignItems: 'center',
        justifyContent: 'center',
    },
    linkRow: {
        marginTop: SPACING.lg,
        borderTopWidth: 1,
        borderTopColor: theme.border,
    },
    footer: {
        borderTopWidth: 1,
        borderTopColor: theme.border,
    },
    footerRow: {
        flexDirection: 'row',
        gap: SPACING.sm,
        width: '100%',
        maxWidth: PAGE_MAX_WIDTH,
        alignSelf: 'center',
        paddingHorizontal: SPACING.md,
        paddingVertical: SPACING.sm,
    },
    footerButton: {
        minHeight: TOUCH.min,
        borderRadius: RADIUS.md,
    },
});
