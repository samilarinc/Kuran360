import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, Image, TextInput, Alert } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as AppleAuthentication from 'expo-apple-authentication';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { useAuth } from '@/contexts/AuthContext';
import { useUserData } from '@/contexts/UserDataContext';
import { hasTesterRequest, removeTesterRequest, requestTesting } from '@/services/roles';
import { restartApp } from '@/services/viewAsMode';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useRole } from '@/hooks/useRole';
import { Bookmark, Bug, ChevronRight, CloudUpload, FlaskConical, LayoutGrid, MapPin, Pencil, ListChecks, Star, Users } from 'lucide-react-native';
import { GoogleLogo } from '@/components/GoogleLogo';
import { RADIUS } from '@/theme';
import { createStyles } from './ProfileScreen.styles';
import { screenLinkProps } from '@/navigation/webLinks';

export const ProfileScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
    const {
        user, userProfile, signOutUser, updateDisplayName, signInWithGoogle, signInWithApple,
        appleSignInAvailable, googleSignInAvailable, deleteAccount,
    } = useAuth();
    const [isDeleting, setIsDeleting] = useState(false);
    const { bookmarks, lastRead } = useUserData();
    const { theme, common, isDarkMode } = useTheme();
    const { t, i18n } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const [isEditingName, setIsEditingName] = useState(false);
    const [newDisplayName, setNewDisplayName] = useState('');
    const [isUpdating, setIsUpdating] = useState(false);

    const handleEditName = () => {
        setNewDisplayName(userProfile?.displayName || user?.displayName || '');
        setIsEditingName(true);
    };

    const handleSaveName = async () => {
        if (!newDisplayName.trim()) {
            Alert.alert(t('profileScreen.nameEmptyTitle'), t('profileScreen.nameEmptyMessage'));
            return;
        }

        if (newDisplayName.trim().length < 2) {
            Alert.alert(t('profileScreen.nameEmptyTitle'), t('profileScreen.nameTooShortMessage'));
            return;
        }

        setIsUpdating(true);
        try {
            await updateDisplayName(newDisplayName.trim());
            setIsEditingName(false);
            Alert.alert(t('profileScreen.nameUpdatedTitle'), t('profileScreen.nameUpdatedMessage'));
        } catch (error) {
            console.error('Error updating display name:', error);
            Alert.alert(t('profileScreen.nameEmptyTitle'), t('profileScreen.nameUpdateErrorMessage'));
        } finally {
            setIsUpdating(false);
        }
    };

    const signedInWithApple = !!user?.providerData.some(p => p.providerId === 'apple.com');

    const runDeleteAccount = async () => {
        setIsDeleting(true);
        try {
            const result = await deleteAccount();
            if (result === 'deleted') {
                Alert.alert(t('profileScreen.deleteAccountDoneTitle'), t('profileScreen.deleteAccountDoneMessage'), [
                    // Removes the account's copies from the device too (services/deviceAccount.ts)
                    { text: t('common.ok'), onPress: restartApp },
                ]);
            } else if (result === 'reauth') {
                Alert.alert(t('profileScreen.deleteAccountReauthTitle'), t('profileScreen.deleteAccountReauthMessage'), [
                    { text: t('profileScreen.cancel'), style: 'cancel' },
                    // Back through the provider the account signed in with
                    { text: t('profileScreen.signInAgain'), onPress: signedInWithApple ? signInWithApple : signInWithGoogle },
                ]);
            }
        } catch (error) {
            console.error('Error deleting account:', error);
            Alert.alert(t('profileScreen.nameEmptyTitle'), t('profileScreen.deleteAccountErrorMessage'));
        } finally {
            setIsDeleting(false);
        }
    };

    const handleDeleteAccount = () => {
        Alert.alert(t('profileScreen.deleteAccountTitle'), t('profileScreen.deleteAccountConfirm'), [
            { text: t('profileScreen.cancel'), style: 'cancel' },
            { text: t('profileScreen.deleteAccount'), style: 'destructive', onPress: runDeleteAccount },
        ]);
    };

    const handleCancelEdit = () => {
        setIsEditingName(false);
        setNewDisplayName('');
    };

    const handleLastReadPress = (lastReadItem: any) => {
        // Navigate to the specific verse
        navigation.navigate('SurahDetail', {
            surah: { number: lastReadItem.surahNumber, name: lastReadItem.surahName, verseCount: 0, verses: [] },
            verseIndex: lastReadItem.verseNumber - 1
        });
    };

    const locale = i18n.language === 'en' ? 'en-US' : 'tr-TR';
    const displayName = userProfile?.displayName || user?.displayName || '';
    const email = user?.email || userProfile?.email || '';
    const { role, isOwner, isAdmin, isTester } = useRole();
    const uid = user?.uid;
    const [requested, setRequested] = useState(false);

    useEffect(() => {
        setRequested(false);
        if (!uid || isTester) return;
        let left = false;
        hasTesterRequest(uid).then(sent => { if (!left) setRequested(sent); }).catch(() => { });
        return () => { left = true; };
    }, [uid, isTester]);

    const toggleRequest = async () => {
        if (!uid) return;
        setRequested(!requested);
        try {
            await (requested ? removeTesterRequest(uid) : requestTesting(uid, displayName, (user?.emailVerified && user.email) || ''));
        } catch (error) {
            console.error('Error sending the tester request:', error);
            setRequested(requested);
            Alert.alert(t('testing.request'), t('testing.saveError'));
        }
    };

    const linkIcon = (Icon: typeof Bookmark) => <Icon size={20} color={theme.iconPrimary} />;
    const links: { key: string; icon: React.ReactNode; title: string; value?: number; onPress: () => void }[] = [
        { key: 'bookmarks', icon: linkIcon(Bookmark), title: t('screenTitles.bookmarks'), value: bookmarks.length, onPress: () => navigation.navigate('Bookmarks') },
        {
            key: 'bugs',
            icon: linkIcon(Bug),
            title: isAdmin ? t('profileScreen.bugReports') : t('profileScreen.myBugReports'),
            onPress: () => navigation.navigate('BugReports'),
        },
        ...(isOwner ? [
            { key: 'users', icon: linkIcon(Users), title: t('screenTitles.users'), onPress: () => navigation.navigate('Users') },
            { key: 'menu-tools', icon: linkIcon(LayoutGrid), title: t('screenTitles.menuTools'), onPress: () => navigation.navigate('MenuTools') },
        ] : []),
        ...(isTester ? [
            { key: 'testing', icon: linkIcon(ListChecks), title: t('screenTitles.testing'), onPress: () => navigation.navigate('Testing') },
            { key: 'mosque-reviews', icon: linkIcon(Star), title: t('mainScreen.menu.mosqueReviews'), onPress: () => navigation.navigate('MosqueReviews') },
            { key: 'mosques', icon: linkIcon(MapPin), title: t('mosquesScreen.title'), onPress: () => navigation.navigate('Mosques') },
        ] : [
            { key: 'tester-request', icon: linkIcon(FlaskConical), title: t(requested ? 'testing.requested' : 'testing.request'), onPress: toggleRequest },
        ]),
    ];

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.profile')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />

            <ScrollView style={common.flex1} contentContainerStyle={common.listContent}>
                {user ? (
                    <View style={styles.page}>
                        {/* The one bold block: the reader's name on the binding green, the initial gilded */}
                        <View style={styles.plate}>
                            {user.photoURL ? (
                                <Image source={{ uri: user.photoURL }} style={styles.avatar} />
                            ) : (
                                <View style={styles.initialMark}>
                                    <Text style={styles.initial}>
                                        {(displayName.charAt(0) || 'U').toLocaleUpperCase(locale)}
                                    </Text>
                                </View>
                            )}
                            {isEditingName ? (
                                <View style={common.flex1}>
                                    <TextInput
                                        style={styles.nameInput}
                                        value={newDisplayName}
                                        onChangeText={setNewDisplayName}
                                        placeholder={t('profileScreen.namePlaceholder')}
                                        placeholderTextColor={theme.featuredMuted}
                                        maxLength={50}
                                        autoFocus
                                        onSubmitEditing={handleSaveName}
                                    />
                                    <View style={common.rowGap}>
                                        <TouchableOpacity style={styles.plateButton} onPress={handleCancelEdit} disabled={isUpdating}>
                                            <Text style={styles.plateButtonText}>{t('profileScreen.cancel')}</Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity style={[styles.plateButton, styles.plateButtonGold]} onPress={handleSaveName} disabled={isUpdating}>
                                            <Text style={[styles.plateButtonText, styles.plateButtonGoldText]}>
                                                {isUpdating ? t('profileScreen.saving') : t('profileScreen.save')}
                                            </Text>
                                        </TouchableOpacity>
                                    </View>
                                </View>
                            ) : (
                                <>
                                    <View style={common.flex1}>
                                        <Text style={styles.name} numberOfLines={2}>{displayName || t('profileScreen.defaultUserName')}</Text>
                                        {!!email && <Text style={styles.email} numberOfLines={1}>{email}</Text>}
                                        <Text style={[styles.email, { color: theme.featuredIcon }]}>{t('roles.title')}: {t(`roles.${role}`)}</Text>
                                    </View>
                                    <TouchableOpacity
                                        style={styles.editNameButton}
                                        onPress={handleEditName}
                                        accessibilityRole="button"
                                        accessibilityLabel={t('profileScreen.editName')}
                                        hitSlop={8}
                                    >
                                        <Pencil size={18} color={theme.featuredIcon} />
                                    </TouchableOpacity>
                                </>
                            )}
                        </View>

                        <Text style={common.groupLabel}>{t('profileScreen.lastReadTitle', { count: lastRead.length })}</Text>
                        {lastRead.length > 0 ? (
                            <View style={[common.groupCard, common.mbLg]}>
                                {lastRead.map((item, index) => (
                                    <TouchableOpacity
                                        key={`${item.surahNumber}-${item.verseNumber}-${item.timestamp}`}
                                        style={[common.listRow, styles.readRow, index > 0 && common.listRowDivider]}
                                        onPress={() => handleLastReadPress(item)}
                                        {...screenLinkProps}
                                    >
                                        <View style={common.flex1}>
                                            <View style={styles.readTitleLine}>
                                                <Text style={styles.readTitle} numberOfLines={1}>
                                                    {t('profileScreen.verseLabel', { surahName: item.surahName, verseNumber: item.verseNumber })}
                                                </Text>
                                                <Text style={common.smallText}>
                                                    {new Date(item.timestamp).toLocaleDateString(locale, { day: 'numeric', month: 'short' })}
                                                </Text>
                                            </View>
                                            <Text style={styles.readText} numberOfLines={1}>{item.verseText}</Text>
                                        </View>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        ) : (
                            <Text style={styles.emptyText}>{t('profileScreen.noLastRead')}</Text>
                        )}

                        <View style={[common.groupCard, common.mbLg]}>
                            {links.map((link, index) => (
                                <TouchableOpacity
                                    key={link.key}
                                    style={[common.listRow, index > 0 && common.listRowDivider]}
                                    onPress={link.onPress}
                                    accessibilityRole="button"
                                >
                                    {link.icon}
                                    <Text style={[common.text, common.flex1]}>{link.title}</Text>
                                    {link.value !== undefined && <Text style={styles.linkValue}>{link.value}</Text>}
                                    <ChevronRight size={18} color={theme.textSecondary} />
                                </TouchableOpacity>
                            ))}
                        </View>

                        <AppButton title={t('profileScreen.signOut')} onPress={signOutUser} variant="outline" size="medium" />
                        <AppButton
                            title={t('profileScreen.deleteAccount')}
                            onPress={handleDeleteAccount}
                            variant="ghost"
                            size="small"
                            loading={isDeleting}
                            disabled={isDeleting}
                            style={common.mtMd}
                            textStyle={{ color: theme.error }}
                        />
                    </View>
                ) : (
                    <View style={[common.sectionCard, styles.signInCard]}>
                        <View style={styles.signInIcon}>
                            <CloudUpload size={26} color={theme.featuredIcon} />
                        </View>
                        <Text style={styles.signInTitle}>{t('profileScreen.signInTitle')}</Text>
                        <Text style={styles.signInText}>{t('profileScreen.signInText')}</Text>
                        <View style={styles.signInButtons}>
                            {appleSignInAvailable && (
                                <AppleAuthentication.AppleAuthenticationButton
                                    buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
                                    buttonStyle={isDarkMode
                                        ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                                        : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                                    cornerRadius={RADIUS.md}
                                    style={styles.appleButton}
                                    onPress={signInWithApple}
                                />
                            )}
                            {googleSignInAvailable && (
                                <TouchableOpacity
                                    style={styles.googleButton}
                                    onPress={signInWithGoogle}
                                    activeOpacity={0.8}
                                    accessibilityRole="button"
                                >
                                    <GoogleLogo size={18} />
                                    <Text style={styles.googleButtonText}>{t('profileScreen.signInWithGoogle')}</Text>
                                </TouchableOpacity>
                            )}
                        </View>
                    </View>
                )}
            </ScrollView>
        </SafeAreaView>
    );
};
