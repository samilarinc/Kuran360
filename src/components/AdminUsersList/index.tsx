import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Eye, Search } from 'lucide-react-native';
import { LoadingView } from '@/components/LoadingView';
import { useAuth } from '@/contexts/AuthContext';
import { useViewAs } from '@/contexts/ViewAsContext';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { DirectoryUser, fetchUserDirectory, matchesUser } from '@/services/adminUsers';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';

const MAX_ROWS = 60;
// Firebase uids are 28 characters; anything that long without a match can still be opened by uid
const UID_PATTERN = /^[A-Za-z0-9]{20,40}$/;

/** Admin only: every user with a profile, searchable; tapping one opens the app as that user (read-only) */
export const AdminUsersList: React.FC<{ navigation: any; refreshKey: number }> = ({ navigation, refreshKey }) => {
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { user } = useAuth();
    const { startViewAs } = useViewAs();
    const [users, setUsers] = useState<DirectoryUser[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [search, setSearch] = useState('');

    const load = useCallback(async () => {
        setError('');
        try {
            setUsers(await fetchUserDirectory());
        } catch (e) {
            console.error('Error loading users:', e);
            setError(t('adminUsers.loadError'));
        } finally {
            setLoading(false);
        }
    }, [t]);

    useEffect(() => { void load(); }, [load, refreshKey]);

    const matches = useMemo(() => users.filter((u) => u.uid !== user?.uid && matchesUser(u, search)), [users, search, user?.uid]);
    const trimmed = search.trim();
    const bareUid = UID_PATTERN.test(trimmed) && !users.some((u) => u.uid === trimmed) && trimmed !== user?.uid ? trimmed : null;
    const locale = i18n.language === 'en' ? 'en-US' : 'tr-TR';

    const open = (target: DirectoryUser) => {
        void startViewAs({ uid: target.uid, name: target.name || target.email || target.uid.slice(0, 8) });
        navigation.navigate('Home');
    };

    const rows: DirectoryUser[] = [
        ...(bareUid ? [{ uid: bareUid, name: '', email: '', updatedAt: 0 }] : []),
        ...matches.slice(0, MAX_ROWS),
    ];

    return (
        <View>
            <View style={styles.searchBox}>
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
                                return (
                                    <TouchableOpacity
                                        key={u.uid}
                                        style={[common.listRow, i > 0 && common.listRowDivider]}
                                        onPress={() => open(u)}
                                        accessibilityRole="button"
                                        accessibilityLabel={t('adminUsers.viewAs', { name: title })}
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
                                        {u.updatedAt > 0 && (
                                            <Text style={common.smallText}>
                                                {new Date(u.updatedAt).toLocaleDateString(locale, { day: 'numeric', month: 'short' })}
                                            </Text>
                                        )}
                                        <Eye size={18} color={theme.iconPrimary} />
                                    </TouchableOpacity>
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
