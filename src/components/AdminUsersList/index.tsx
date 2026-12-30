import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Eye, Search } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { guideTarget } from '@/services/guide';
import { LoadingView } from '@/components/LoadingView';
import { RuledChoice } from '@/components/RuledChoice';
import { useAuth } from '@/contexts/AuthContext';
import { useViewAs } from '@/contexts/ViewAsContext';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { DirectoryUser, fetchUserDirectory, matchesUser } from '@/services/adminUsers';
import { fetchRoles, fetchTesterRequests, GivenRole, giveRole, removeTesterRequest, Role, ROLES, TesterRequest } from '@/services/roles';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';

const MAX_ROWS = 60;
// Firebase uids are 28 characters; anything that long without a match can still be opened by uid
const UID_PATTERN = /^[A-Za-z0-9]{20,40}$/;

/** Owner only: the requests to be a tester, and every user with a profile; tapping one gives a role or opens the app as them (read-only) */
export const AdminUsersList: React.FC<{ navigation: any; refreshKey: number }> = ({ navigation, refreshKey }) => {
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { user } = useAuth();
    const { startViewAs } = useViewAs();
    const [users, setUsers] = useState<DirectoryUser[]>([]);
    const [roles, setRoles] = useState<Map<string, GivenRole>>(new Map());
    const [requests, setRequests] = useState<TesterRequest[]>([]);
    const [openUid, setOpenUid] = useState<string | null>(null);
    const [saveError, setSaveError] = useState('');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [search, setSearch] = useState('');

    const load = useCallback(async () => {
        setError('');
        try {
            const [directory, given, asked] = await Promise.all([fetchUserDirectory(), fetchRoles(), fetchTesterRequests()]);
            setUsers(directory);
            setRoles(given);
            setRequests(asked);
        } catch (e) {
            console.error('Error loading users:', e);
            setError(t('adminUsers.loadError'));
        } finally {
            setLoading(false);
        }
    }, [t]);

    useEffect(() => { void load(); }, [load, refreshKey]);

    // Those with a role first, each group newest first
    const matches = useMemo(() => {
        const found = users.filter((u) => u.uid !== user?.uid && matchesUser(u, search));
        return [...found.filter((u) => roles.has(u.uid)), ...found.filter((u) => !roles.has(u.uid))];
    }, [users, roles, search, user?.uid]);
    const trimmed = search.trim();
    const bareUid = UID_PATTERN.test(trimmed) && !users.some((u) => u.uid === trimmed) && trimmed !== user?.uid ? trimmed : null;
    const locale = i18n.language === 'en' ? 'en-US' : 'tr-TR';

    const open = (target: DirectoryUser) => {
        void startViewAs({ uid: target.uid, name: target.name || target.email || target.uid.slice(0, 8) });
        navigation.navigate('Home');
    };

    const save = async (work: () => Promise<unknown>, done: () => void) => {
        setSaveError('');
        try {
            await work();
            done();
        } catch (e) {
            console.error('Error saving the role:', e);
            setSaveError(t('adminUsers.roleError'));
        }
    };
    const dropRequest = (uid: string) => setRequests((list) => list.filter((request) => request.uid !== uid));

    const setRole = (uid: string, role: Role, email: string) => save(() => giveRole(uid, { role, email }), () => {
        setRoles((given) => {
            const next = new Map(given);
            if (role === 'user') next.delete(uid);
            else next.set(uid, { role, email });
            return next;
        });
        dropRequest(uid);
    });

    const chooseRole = (uid: string, name: string, role: Role) => {
        if (role === (roles.get(uid)?.role ?? 'user')) return;
        const email = roles.get(uid)?.email || requests.find((request) => request.uid === uid)?.email || '';
        if (role !== 'admin') {
            void setRole(uid, role, email);
            return;
        }
        // Names and profile emails are written by the user: an admin must be someone whose account is known
        if (!email) {
            Alert.alert(t('adminUsers.adminTitle'), t('adminUsers.adminNeedsEmail'));
            return;
        }
        Alert.alert(t('adminUsers.adminTitle'), `${email}\nUID: ${uid}\n\n${t('adminUsers.adminConfirm', { name })}`, [
            { text: t('contentReports.cancel'), style: 'cancel' },
            { text: t('adminUsers.adminTitle'), onPress: () => setRole(uid, 'admin', email) },
        ]);
    };

    const rows: DirectoryUser[] = [
        ...(bareUid ? [{ uid: bareUid, name: '', email: '', updatedAt: 0 }] : []),
        ...matches.slice(0, MAX_ROWS),
    ];

    return (
        <View>
            <View ref={guideTarget('users-search')} collapsable={false} style={styles.searchBox}>
                <Search size={18} color={theme.textSecondary} />
                <TextInput
                    style={styles.searchInput}
                    value={search}
                    onChangeText={setSearch}
                    placeholder={t('adminUsers.searchPlaceholder')}
                    placeholderTextColor={theme.textSecondary}
                    autoCapitalize="none"
                    autoCorrect={false}
                    clearButtonMode="while-editing"
                />
            </View>

            {loading ? (
                <LoadingView />
            ) : error ? (
                <Text style={styles.errorText}>{error}</Text>
            ) : (
                <>
                    {!!saveError && <Text style={styles.errorText}>{saveError}</Text>}
                    {requests.length > 0 && (
                        <>
                            <Text style={common.groupLabel}>{t('adminUsers.requests')}</Text>
                            <View ref={guideTarget('users-requests')} collapsable={false} style={[common.groupCard, common.mbLg]}>
                                {requests.map((request, i) => (
                                    <View key={request.uid} style={[styles.request, i > 0 && common.listRowDivider]}>
                                        <Text style={styles.name} numberOfLines={1}>{request.name}</Text>
                                        <Text style={common.smallText} selectable>{request.email || t('adminUsers.noVerifiedEmail')}</Text>
                                        <Text style={common.smallText} selectable>UID: {request.uid}</Text>
                                        <View style={[common.rowGap, common.mtSm]}>
                                            <AppButton title={t('adminUsers.accept')} size="small" onPress={() => setRole(request.uid, 'tester', request.email)} />
                                            <AppButton
                                                title={t('adminUsers.reject')}
                                                size="small"
                                                variant="ghost"
                                                onPress={() => save(() => removeTesterRequest(request.uid), () => dropRequest(request.uid))}
                                            />
                                        </View>
                                    </View>
                                ))}
                            </View>
                        </>
                    )}
                    <View style={common.groupHeader}>
                        <Text style={common.groupHeaderLabel}>{t('adminUsers.count', { count: matches.length })}</Text>
                    </View>
                    {rows.length === 0 ? (
                        <Text style={styles.emptyText}>{t('adminUsers.empty')}</Text>
                    ) : (
                        <View style={common.groupCard}>
                            {rows.map((u, i) => {
                                const title = u.name || u.email || u.uid;
                                const initial = (u.name || u.email || '?').trim().charAt(0).toLocaleUpperCase('tr-TR');
                                const { role, email: verified } = roles.get(u.uid) ?? { role: 'user' as const, email: '' };
                                const expanded = openUid === u.uid;
                                return (
                                    <View
                                        key={u.uid}
                                        ref={i === 0 ? guideTarget('users-user') : undefined}
                                        collapsable={i === 0 ? false : undefined}
                                        style={i > 0 && common.listRowDivider}
                                    >
                                        <TouchableOpacity
                                            style={common.listRow}
                                            onPress={() => setOpenUid(expanded ? null : u.uid)}
                                            accessibilityRole="button"
                                            accessibilityState={{ expanded }}
                                        >
                                            <View style={styles.avatar}>
                                                <Text style={styles.avatarText}>{u.name || u.email ? initial : '#'}</Text>
                                            </View>
                                            <View style={common.flex1}>
                                                <Text style={styles.name} numberOfLines={1}>{title}</Text>
                                                <Text style={common.smallText} numberOfLines={1}>
                                                    {u.name && u.email ? u.email : u.uid}
                                                </Text>
                                            </View>
                                            {role !== 'user' ? (
                                                <Text style={styles.role}>{t(`roles.${role}`)}</Text>
                                            ) : u.updatedAt > 0 && (
                                                <Text style={common.smallText}>
                                                    {new Date(u.updatedAt).toLocaleDateString(locale, { day: 'numeric', month: 'short' })}
                                                </Text>
                                            )}
                                        </TouchableOpacity>
                                        {expanded && (
                                            <View style={styles.identity}>
                                                <Text style={common.smallText} selectable>
                                                    {verified ? t('adminUsers.verifiedEmail', { email: verified }) : t('adminUsers.noVerifiedEmail')}
                                                </Text>
                                                <Text style={common.smallText} selectable>UID: {u.uid}</Text>
                                            </View>
                                        )}
                                        {expanded && (
                                            <View style={styles.actions}>
                                                {ROLES.map((choice) => (
                                                    <RuledChoice key={choice} label={t(`roles.${choice}`)} selected={role === choice} onPress={() => chooseRole(u.uid, title, choice)} />
                                                ))}
                                                <TouchableOpacity
                                                    style={styles.viewAs}
                                                    onPress={() => open(u)}
                                                    hitSlop={12}
                                                    accessibilityRole="button"
                                                    accessibilityLabel={t('adminUsers.viewAs', { name: title })}
                                                >
                                                    <Eye size={20} color={theme.iconPrimary} />
                                                </TouchableOpacity>
                                            </View>
                                        )}
                                    </View>
                                );
                            })}
                        </View>
                    )}
                </>
            )}
        </View>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    searchBox: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
        paddingHorizontal: SPACING.md,
        marginBottom: SPACING.md,
        minHeight: 48,
        borderRadius: RADIUS.lg,
        borderWidth: 1,
        borderColor: theme.border,
        backgroundColor: theme.cardBackground,
    },
    searchInput: {
        flex: 1,
        fontSize: FONT_SIZES.medium,
        color: theme.text,
        paddingVertical: SPACING.sm,
    },
    avatar: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.primary + '18',
    },
    avatarText: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        color: theme.iconPrimary,
    },
    name: {
        ...common.text,
        fontWeight: '600',
    },
    role: {
        ...common.smallText,
        fontWeight: '600',
        color: theme.accent,
    },
    request: {
        padding: SPACING.md,
    },
    identity: {
        paddingHorizontal: SPACING.md,
    },
    actions: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.lg,
        paddingHorizontal: SPACING.md,
        paddingBottom: SPACING.sm,
    },
    viewAs: {
        marginLeft: 'auto',
    },
    errorText: {
        ...common.smallText,
        color: theme.error,
        marginVertical: SPACING.md,
    },
    emptyText: {
        ...common.emptyStateText,
        marginVertical: SPACING.lg,
    },
});
