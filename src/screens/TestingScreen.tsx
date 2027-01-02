import React, { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Footprints, Trash2 } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { guideTarget } from '@/services/guide';
import { LoadingView } from '@/components/LoadingView';
import { McpLinkCard } from '@/components/McpLinkCard';
import { RuledChoice } from '@/components/RuledChoice';
import { ScrollView } from '@/components/Scrollable';
import { ToolAccessList } from '@/components/ToolAccessList';
import { useAuth } from '@/contexts/AuthContext';
import { useBugReport } from '@/contexts/BugReportContext';
import { CommonStyles, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { AVAILABLE_TOOLS, MENU_TOOLS } from '@/data/menuTools';
import { useRole } from '@/hooks/useRole';
import { useTestingTools } from '@/hooks/useTestingTools';
import {
    addTestItems, fetchAllAnswers, fetchMyAnswers, fetchTestItems, removeTestItem, saveMyAnswers, splitTestItems, TestAnswer, TestAnswers, TesterAnswers, TestItem,
} from '@/services/testing';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';
import { WalkRecorderNative } from '../../modules/walk-recorder';

const ANSWERS: TestAnswer[] = ['ok', 'problem'];

/** Testers: the list of things to try, and the pages not open to everyone yet. The admin writes the list and sees the answers; the owner also moves menu tools between testers and everyone */
export const TestingScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { user, viewAs, userProfile, loading: authLoading } = useAuth();
    const { openBugReport } = useBugReport();
    const { isOwner, isAdmin, isTester } = useRole();
    const { testing } = useTestingTools();
    const uid = user?.uid;

    const [items, setItems] = useState<TestItem[]>([]);
    const [mine, setMine] = useState<TestAnswers>({});
    const [everyone, setEveryone] = useState<TesterAnswers[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [draft, setDraft] = useState('');
    const [adding, setAdding] = useState(false);
    const [refreshes, setRefreshes] = useState(0);

    const load = useCallback(async () => {
        if (!uid || !isTester) return;
        setError('');
        try {
            const [list, answers, all] = await Promise.all([fetchTestItems(), fetchMyAnswers(uid), isAdmin ? fetchAllAnswers() : []]);
            setItems(list);
            setMine(answers);
            setEveryone(all);
        } catch (e) {
            console.error('Error loading the test list:', e);
            setError(t('testing.loadError'));
        } finally {
            setLoading(false);
        }
    }, [uid, isTester, isAdmin, t]);

    useEffect(() => { void load(); }, [load]);

    const refresh = () => {
        setRefreshes(count => count + 1);
        void load();
    };

    const answer = async (id: string, value: TestAnswer) => {
        if (!uid) return;
        const before = mine;
        // Answers to items that are gone are dropped on the way
        const next: TestAnswers = Object.fromEntries(items.filter(item => mine[item.id]).map(item => [item.id, mine[item.id]]));
        if (mine[id] === value) delete next[id];
        else next[id] = value;
        setMine(next);
        setError('');
        if (next[id] === 'problem') openBugReport();
        const name = userProfile?.displayName || user?.displayName || '';
        try {
            await saveMyAnswers(uid, name, next);
            setEveryone(all => (isAdmin ? [...all.filter(tester => tester.uid !== uid), { uid, name, answers: next }] : all));
        } catch (e) {
            console.error('Error saving the test answer:', e);
            setMine(before);
            setError(t('testing.saveError'));
        }
    };

    const add = async () => {
        setAdding(true);
        try {
            await addTestItems(splitTestItems(draft));
            setDraft('');
            await load();
        } catch (e) {
            console.error('Error adding test items:', e);
            setError(t('testing.saveError'));
        } finally {
            setAdding(false);
        }
    };

    const remove = (item: TestItem) => Alert.alert(t('testing.removeTitle'), item.text, [
        { text: t('contentReports.cancel'), style: 'cancel' },
        {
            text: t('contentReports.delete'),
            style: 'destructive',
            onPress: () => removeTestItem(item.id)
                .then(() => setItems(list => list.filter(other => other.id !== item.id)))
                .catch(() => setError(t('testing.saveError'))),
        },
    ]);

    const links = [
        ...AVAILABLE_TOOLS.filter(id => testing.has(id)).map(id => {
            const { Icon, titleKey, screen, params } = MENU_TOOLS[id];
            return { key: id, Icon, title: t(titleKey), screen, params };
        }),
        ...(WalkRecorderNative ? [{ key: 'walk-recorder', Icon: Footprints, title: t('walkRecorder.title'), screen: 'UmrahProgress', params: undefined }] : []),
    ];

    const renderItem = (item: TestItem, index: number) => {
        const works = everyone.filter(tester => tester.answers[item.id] === 'ok').length;
        const problems = everyone.filter(tester => tester.answers[item.id] === 'problem').map(tester => tester.name || tester.uid.slice(0, 8));
        return (
            <View key={item.id} style={[styles.item, index > 0 && common.listRowDivider]}>
                <Text style={common.text} selectable>{item.text}</Text>
                <View style={styles.answers}>
                    {ANSWERS.map(value => (
                        <RuledChoice key={value} label={t(`testing.answer.${value}`)} selected={mine[item.id] === value} onPress={() => answer(item.id, value)} />
                    ))}
                    {isAdmin && (
                        <TouchableOpacity style={styles.remove} onPress={() => remove(item)} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('contentReports.delete')}>
                            <Trash2 size={18} color={theme.textSecondary} />
                        </TouchableOpacity>
                    )}
                </View>
                {works > 0 && <Text style={common.smallText}>{t('testing.works', { count: works })}</Text>}
                {problems.length > 0 && <Text style={[common.smallText, { color: theme.error }]}>{t('testing.problems', { names: problems.join(', ') })}</Text>}
            </View>
        );
    };

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('screenTitles.testing')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />
            {authLoading || (isTester && loading) ? (
                <LoadingView />
            ) : !isTester ? (
                <View style={common.emptyState}>
                    <Text style={common.emptyStateText}>{t('testing.testersOnly')}</Text>
                </View>
            ) : (
                <ScrollView
                    keepPlace="visit"
                    style={common.flex1}
                    contentContainerStyle={common.listContent}
                    keyboardShouldPersistTaps="handled"
                    refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} tintColor={theme.primary} />}
                >
                    {!!error && <Text style={styles.error}>{error}</Text>}
                    {items.length > 0
                        ? <View ref={guideTarget('testing-list')} collapsable={false} style={[common.groupCard, common.mbLg]}>{items.map(renderItem)}</View>
                        : !error && <Text style={[common.emptyStateText, common.mbLg]}>{t('testing.empty')}</Text>}

                    {isAdmin && (
                        <View ref={guideTarget('testing-add')} collapsable={false} style={common.mbLg}>
                            <TextInput
                                style={styles.input}
                                value={draft}
                                onChangeText={setDraft}
                                placeholder={t('testing.addPlaceholder')}
                                placeholderTextColor={theme.textSecondary}
                                multiline
                            />
                            <AppButton title={t('testing.add')} onPress={add} loading={adding} disabled={adding || !splitTestItems(draft).length} size="small" />
                        </View>
                    )}

                    {/* Viewing as someone else writes nothing, so a link made there would not exist */}
                    {uid && !viewAs && <McpLinkCard uid={uid} refresh={refreshes} />}

                    {links.length > 0 && <Text style={common.groupLabel}>{t('testing.pages')}</Text>}
                    <View
                        ref={links.length > 0 ? guideTarget('testing-pages') : undefined}
                        collapsable={false}
                        style={[links.length > 0 && common.groupCard, common.mbLg]}
                    >
                        {links.map(({ key, Icon, title, screen, params }, index) => (
                            <TouchableOpacity
                                key={key}
                                style={[common.listRow, index > 0 && common.listRowDivider]}
                                onPress={() => navigation.navigate(screen, params)}
                                accessibilityRole="button"
                            >
                                <Icon size={20} color={theme.iconPrimary} />
                                <Text style={[common.text, common.flex1]}>{title}</Text>
                                <ChevronRight size={18} color={theme.textSecondary} />
                            </TouchableOpacity>
                        ))}
                    </View>

                    {isOwner && <ToolAccessList />}
                </ScrollView>
            )}
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    item: {
        paddingHorizontal: SPACING.md,
        paddingTop: SPACING.md,
        paddingBottom: SPACING.sm,
    },
    answers: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.lg,
    },
    remove: {
        marginLeft: 'auto',
    },
    input: {
        minHeight: 88,
        padding: SPACING.md,
        marginBottom: SPACING.sm,
        borderRadius: RADIUS.lg,
        borderWidth: 1,
        borderColor: theme.border,
        backgroundColor: theme.cardBackground,
        color: theme.text,
        fontSize: FONT_SIZES.medium,
        textAlignVertical: 'top',
    },
    error: {
        ...common.smallText,
        color: theme.error,
        marginBottom: SPACING.md,
    },
});
