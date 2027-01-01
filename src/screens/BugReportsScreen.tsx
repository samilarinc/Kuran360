import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, TextInput, RefreshControl, Alert, Platform, StyleSheet } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Check, Eye, Plus, Trash2 } from 'lucide-react-native';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { guideTarget } from '@/services/guide';
import { LoadingView } from '@/components/LoadingView';
import { LinkifiedText } from '@/components/LinkifiedText';
import { SearchFilterPill } from '@/components/SearchFilterPill';
import { ContentReportsList } from '@/components/ContentReportsList';
import { useAuth } from '@/contexts/AuthContext';
import { useBugReport } from '@/contexts/BugReportContext';
import { useViewAs } from '@/contexts/ViewAsContext';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { useRole } from '@/hooks/useRole';
import {
    BugReport, BugReportStatus, fetchBugReports, resolveBugReport, reopenBugReport, deleteBugReport, MAX_RESOLUTION_NOTE_LENGTH, BUG_REPORTS_PAGE,
} from '@/services/bugReport';
import { FONT_SIZES, SPACING, Theme, RADIUS } from '@/theme';

type Filter = BugReportStatus | 'all';
const FILTERS: Filter[] = ['new', 'resolved', 'all'];

export const BugReportsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { user, loading: authLoading } = useAuth();
    const { openBugReport, submittedCount } = useBugReport();
    const { startViewAs } = useViewAs();
    const { isAdmin, isOwner } = useRole();
    const uid = user?.uid;

    const [reports, setReports] = useState<BugReport[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [hasMore, setHasMore] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [error, setError] = useState('');
    const [filter, setFilter] = useState<Filter>('new');
    const [expandedId, setExpandedId] = useState<string | null>(null);
    // The report whose resolution note is being written, and the draft
    const [resolvingId, setResolvingId] = useState<string | null>(null);
    const [noteDraft, setNoteDraft] = useState('');
    const [saving, setSaving] = useState(false);
    // The admin also reviews reported hatims here
    const [tab, setTab] = useState<'bugs' | 'content'>('bugs');
    const [contentRefreshKey, setContentRefreshKey] = useState(0);

    const load = useCallback(async () => {
        if (!uid) return;
        setError('');
        try {
            const page = await fetchBugReports(uid, isAdmin);
            setReports(page);
            setHasMore(isAdmin && page.length === BUG_REPORTS_PAGE);
        } catch (e) {
            console.error('Error loading bug reports:', e);
            setError(t('bugReportsScreen.loadError'));
        }
    }, [t, uid, isAdmin]);

    // Also reloads after a report is sent from the modal
    useEffect(() => {
        if (!uid) {
            setReports([]);
            setLoading(false);
            return;
        }
        void load().finally(() => setLoading(false));
    }, [uid, load, submittedCount]);

    const handleRefresh = async () => {
        if (tab !== 'bugs') {
            setContentRefreshKey(key => key + 1);
            return;
        }
        setRefreshing(true);
        await load();
        setRefreshing(false);
    };

    const loadMore = async () => {
        if (!uid) return;
        setLoadingMore(true);
        try {
            const page = await fetchBugReports(uid, isAdmin, reports[reports.length - 1]?.createdAt);
            setReports(prev => [...prev, ...page]);
            setHasMore(page.length === BUG_REPORTS_PAGE);
        } catch (e) {
            console.error('Error loading more bug reports:', e);
            setError(t('bugReportsScreen.loadError'));
        } finally {
            setLoadingMore(false);
        }
    };

    const updateLocal = (id: string, changes: Partial<BugReport>) =>
        setReports(prev => prev.map(r => (r.id === id ? { ...r, ...changes } : r)));

    const startResolving = (report: BugReport) => {
        setResolvingId(report.id);
        setNoteDraft(report.resolutionNote ?? '');
    };

    const handleResolve = async (id: string) => {
        setSaving(true);
        try {
            await resolveBugReport(id, noteDraft);
            updateLocal(id, { status: 'resolved', resolutionNote: noteDraft.trim(), resolvedAt: Date.now() });
            setResolvingId(null);
        } catch (e) {
            console.error('Error resolving bug report:', e);
            setError(t('bugReportsScreen.updateError'));
        } finally {
            setSaving(false);
        }
    };

    const handleReopen = async (id: string) => {
        try {
            await reopenBugReport(id);
            updateLocal(id, { status: 'new' });
        } catch (e) {
            console.error('Error reopening bug report:', e);
            setError(t('bugReportsScreen.updateError'));
        }
    };

    const removeReport = async (id: string) => {
        try {
            await deleteBugReport(id);
            setReports(prev => prev.filter(r => r.id !== id));
        } catch (e) {
            console.error('Error deleting bug report:', e);
            setError(t('bugReportsScreen.updateError'));
        }
    };

    const handleDelete = (id: string) => {
        Alert.alert(t('bugReportsScreen.deleteTitle'), t('bugReportsScreen.deleteConfirm'), [
            { text: t('bugReportsScreen.cancel'), style: 'cancel' },
            { text: t('bugReportsScreen.delete'), style: 'destructive', onPress: () => removeReport(id) },
        ]);
    };

    const counts: Record<Filter, number> = {
        new: reports.filter(r => r.status !== 'resolved').length,
        resolved: reports.filter(r => r.status === 'resolved').length,
        all: reports.length,
    };
    const visibleReports = reports.filter(r =>
        filter === 'all' || (filter === 'resolved' ? r.status === 'resolved' : r.status !== 'resolved'),
    );
    const locale = i18n.language === 'en' ? 'en-US' : 'tr-TR';

    const today = new Date();
    const dayLabel = (time: number) => {
        const date = new Date(time);
        const days = Math.round((new Date(today.toDateString()).getTime() - new Date(date.toDateString()).getTime()) / 86400000);
        if (days === 0) return t('bugReportsScreen.today');
        if (days === 1) return t('bugReportsScreen.yesterday');
        return date.toLocaleDateString(locale, { day: 'numeric', month: 'long', ...(date.getFullYear() !== today.getFullYear() && { year: 'numeric' }) });
    };
    // Reports grouped by the day they were sent, newest day first
    const days: { label: string; reports: BugReport[] }[] = [];
    for (const report of visibleReports) {
        const label = dayLabel(report.createdAt);
        const last = days[days.length - 1];
        if (last?.label === label) last.reports.push(report);
        else days.push({ label, reports: [report] });
    }

    const viewAsSender = (report: BugReport) => {
        void startViewAs({ uid: report.uid, name: report.name || report.email || report.uid.slice(0, 8) });
        navigation.navigate('Home');
    };

    const renderReport = (report: BugReport, index: number, first: boolean) => {
        const expanded = expandedId === report.id;
        const resolved = report.status === 'resolved';
        const sender = report.name || report.email || t('bugReportsScreen.anonymous');
        const device = [report.platform, report.osVersion, report.appVersion && `v${report.appVersion}`].filter(Boolean).join(' ');
        const time = new Date(report.createdAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
        const meta = [report.screen, device].filter(Boolean).join('  ·  ');

        return (
            <View key={report.id} style={[styles.report, index > 0 && common.listRowDivider, expanded && styles.reportOpen]}>
                <TouchableOpacity
                    ref={first ? guideTarget('bug-reports-report') : undefined}
                    onPress={() => setExpandedId(expanded ? null : report.id)}
                    style={styles.reportHead}
                    accessibilityRole="button"
                    accessibilityState={{ expanded }}
                >
                    <View
                        style={[common.diamondMark, styles.mark, resolved
                            ? { borderColor: theme.textSecondary, backgroundColor: 'transparent' }
                            : { borderColor: theme.accent, backgroundColor: theme.accent }]}
                        accessibilityLabel={t(`bugReportsScreen.status.${resolved ? 'resolved' : 'new'}`)}
                    />
                    <View style={common.flex1}>
                        <View style={styles.titleLine}>
                            <Text style={[styles.sender, resolved && styles.muted]} numberOfLines={1}>
                                {isAdmin ? sender : t(`bugReportsScreen.status.${resolved ? 'resolved' : 'new'}`)}
                            </Text>
                            <Text style={common.smallText}>{time}</Text>
                        </View>
                        <Text style={[common.text, resolved && styles.muted]} numberOfLines={expanded ? undefined : 2} selectable={expanded}>
                            {report.message}
                        </Text>
                        {!!meta && <Text style={[common.smallText, styles.meta]} numberOfLines={1}>{meta}</Text>}
                    </View>
                </TouchableOpacity>

                {expanded && (
                    <View style={styles.reportBody}>
                        {resolved && !!report.resolutionNote && resolvingId !== report.id && (
                            <View style={styles.noteBox}>
                                <Text style={[common.sectionLabel, common.mbXs]}>{t('bugReportsScreen.resolutionNote')}</Text>
                                <LinkifiedText style={common.text} selectable>{report.resolutionNote}</LinkifiedText>
                            </View>
                        )}

                        {isAdmin && (
                            <>
                                <DetailRow label={t('bugReportsScreen.sender')} value={[report.name, report.email].filter(Boolean).join('\n')} />
                                <DetailRow label={t('bugReportsScreen.deviceModel')} value={report.deviceModel} />
                                <DetailRow label={t('bugReportsScreen.language')} value={report.language} />
                                <DetailRow label="UID" value={report.uid} />
                                <DetailRow label={t('bugReportsScreen.settings')} value={report.settings} mono />
                                <DetailRow label={t('bugReportsScreen.logs')} value={report.logs || t('bugReportsScreen.noLogs')} mono />

                                {resolvingId === report.id ? (
                                    <View style={styles.actions}>
                                        <Text style={[common.sectionLabel, common.mbXs]}>{t('bugReportsScreen.resolutionNote')}</Text>
                                        <TextInput
                                            style={styles.noteInput}
                                            placeholder={t('bugReportsScreen.resolutionNotePlaceholder')}
                                            placeholderTextColor={theme.textSecondary}
                                            multiline
                                            value={noteDraft}
                                            maxLength={MAX_RESOLUTION_NOTE_LENGTH}
                                            onChangeText={setNoteDraft}
                                            autoFocus
                                        />
                                        <View style={common.rowGap}>
                                            <AppButton
                                                title={t('bugReportsScreen.saveResolved')}
                                                onPress={() => handleResolve(report.id)}
                                                loading={saving}
                                                disabled={saving}
                                                size="small"
                                                style={common.flex1}
                                            />
                                            <AppButton
                                                title={t('bugReportsScreen.cancel')}
                                                onPress={() => setResolvingId(null)}
                                                variant="outline"
                                                size="small"
                                            />
                                        </View>
                                    </View>
                                ) : (
                                    <View style={[common.rowWrap, styles.actions]}>
                                        <AppButton
                                            title={resolved ? t('bugReportsScreen.editNote') : t('bugReportsScreen.markResolved')}
                                            onPress={() => startResolving(report)}
                                            variant={resolved ? 'outline' : 'primary'}
                                            size="small"
                                            icon={resolved ? undefined : <Check size={16} color={theme.headerText} />}
                                        />
                                        {resolved && (
                                            <AppButton
                                                title={t('bugReportsScreen.reopen')}
                                                onPress={() => handleReopen(report.id)}
                                                variant="outline"
                                                size="small"
                                            />
                                        )}
                                        {isOwner && !!report.uid && report.uid !== uid && (
                                            <AppButton
                                                title={t('viewAs.start')}
                                                onPress={() => viewAsSender(report)}
                                                variant="outline"
                                                size="small"
                                                icon={<Eye size={16} color={theme.iconPrimary} />}
                                            />
                                        )}
                                        <AppButton
                                            title={t('bugReportsScreen.delete')}
                                            onPress={() => handleDelete(report.id)}
                                            variant="ghost"
                                            size="small"
                                            icon={<Trash2 size={16} color={theme.error} />}
                                            textStyle={{ color: theme.error }}
                                        />
                                    </View>
                                )}
                            </>
                        )}
                    </View>
                )}
            </View>
        );
    };

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={isAdmin ? t('screenTitles.bugReports') : t('screenTitles.myBugReports')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />

            {/* Wait for the saved sign-in too, so a signed-in user doesn't see the sign-in prompt flash first */}
            {loading || authLoading ? (
                <LoadingView />
            ) : !uid ? (
                <View style={common.emptyState}>
                    <Text style={[common.emptyStateText, common.mbLg]}>{t('bugReportsScreen.signInToSee')}</Text>
                    <AppButton title={t('bugReportsScreen.newReport')} onPress={openBugReport} icon={<Plus size={16} color={theme.headerText} />} />
                </View>
            ) : (
                <ScrollView
                    keepPlace="visit"
                    style={common.flex1}
                    contentContainerStyle={styles.content}
                    keyboardShouldPersistTaps="handled"
                    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={theme.primary} />}
                >
                    {isAdmin && (
                        <View ref={guideTarget('bug-reports-tabs')} collapsable={false} style={[common.segmented, common.mbMd]} accessibilityRole="tablist">
                            {(['bugs', 'content'] as const).map(key => {
                                const active = tab === key;
                                return (
                                    <TouchableOpacity
                                        key={key}
                                        style={[common.segment, active && common.segmentActive]}
                                        onPress={() => setTab(key)}
                                        activeOpacity={0.8}
                                        accessibilityRole="tab"
                                        accessibilityState={{ selected: active }}
                                    >
                                        <Text style={[common.segmentText, active && common.segmentTextActive]} numberOfLines={1}>
                                            {t(key === 'bugs' ? 'contentReports.tabBugs' : 'contentReports.tabContent')}
                                        </Text>
                                        {active && <View style={common.segmentGilding} />}
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    )}

                    {tab === 'content' ? (
                        <ContentReportsList navigation={navigation} refreshKey={contentRefreshKey} />
                    ) : (
                    <>
                    {!isAdmin && (
                        <View ref={guideTarget('bug-reports-new')} collapsable={false}>
                            <AppButton
                                title={t('bugReportsScreen.newReport')}
                                onPress={openBugReport}
                                icon={<Plus size={16} color={theme.headerText} />}
                                style={common.mbMd}
                            />
                        </View>
                    )}

                    <View ref={guideTarget('bug-reports-filters')} collapsable={false} style={[common.rowWrap, common.mbMd]}>
                        {FILTERS.map(f => (
                            <SearchFilterPill
                                key={f}
                                label={`${t(`bugReportsScreen.filter.${f}`)} (${counts[f]})`}
                                selected={filter === f}
                                onPress={() => setFilter(f)}
                            />
                        ))}
                        {Platform.OS === 'web' && (
                            <AppButton title={t('bugReportsScreen.refresh')} onPress={handleRefresh} variant="ghost" size="small" loading={refreshing} />
                        )}
                    </View>

                    {!!error && <Text style={styles.errorText}>{error}</Text>}

                    {visibleReports.length === 0 ? (
                        <Text style={styles.emptyText}>{t('bugReportsScreen.empty')}</Text>
                    ) : (
                        days.map((day, dayIndex) => (
                            <View key={day.label} style={common.mbMd}>
                                <Text style={common.groupLabel}>{day.label}</Text>
                                <View style={common.groupCard}>{day.reports.map((report, index) => renderReport(report, index, dayIndex === 0 && index === 0))}</View>
                            </View>
                        ))
                    )}
                    {hasMore && <AppButton title={t('contentReports.loadMore')} onPress={loadMore} variant="outline" size="small" loading={loadingMore} />}
                    </>
                    )}
                </ScrollView>
            )}
        </SafeAreaView>
    );
};

const DetailRow: React.FC<{ label: string; value: string; mono?: boolean }> = ({ label, value, mono }) => {
    const { common } = useTheme();
    const styles = useThemedStyles(createStyles);
    if (!value) return null;
    return (
        <View style={styles.detailRow}>
            <Text style={[common.sectionLabel, common.mbXs]}>{label}</Text>
            <Text style={mono ? styles.monoText : common.text} selectable>{value}</Text>
        </View>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    content: {
        padding: SPACING.md,
        paddingBottom: SPACING.xl,
    },
    noteBox: {
        marginTop: SPACING.sm,
        padding: SPACING.sm,
        borderRadius: RADIUS.sm,
        borderLeftWidth: 3,
        borderLeftColor: theme.primary,
        backgroundColor: theme.primary + '10',
    },
    noteInput: {
        ...common.input,
        ...common.textArea,
        backgroundColor: theme.background,
        marginBottom: SPACING.sm,
    },
    report: {
        paddingHorizontal: SPACING.md,
    },
    // The open report sits a shade apart from its neighbours
    reportOpen: {
        backgroundColor: theme.primary + '08',
    },
    reportHead: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: SPACING.md,
        paddingVertical: SPACING.md,
    },
    mark: {
        marginTop: 6,
    },
    titleLine: {
        flexDirection: 'row',
        alignItems: 'baseline',
        justifyContent: 'space-between',
        gap: SPACING.sm,
        marginBottom: 2,
    },
    sender: {
        ...common.text,
        fontWeight: '600',
        flex: 1,
    },
    muted: {
        color: theme.textSecondary,
    },
    meta: {
        marginTop: SPACING.xs,
    },
    reportBody: {
        // Lines up with the text column, past the diamond
        paddingLeft: 10 + SPACING.md,
        paddingBottom: SPACING.md,
    },
    actions: {
        marginTop: SPACING.md,
        gap: SPACING.sm,
    },
    detailRow: {
        marginTop: SPACING.sm,
    },
    monoText: {
        fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
        fontSize: FONT_SIZES.small - 2,
        color: theme.text,
        backgroundColor: theme.background,
        padding: SPACING.sm,
        borderRadius: RADIUS.sm,
    },
    errorText: {
        ...common.smallText,
        color: theme.error,
        marginBottom: SPACING.sm,
    },
    emptyText: {
        ...common.emptyStateText,
        marginVertical: SPACING.lg,
    },
});
