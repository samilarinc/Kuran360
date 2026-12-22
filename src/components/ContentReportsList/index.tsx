import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Alert, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppButton } from '@/components/AppButton';
import { LoadingView } from '@/components/LoadingView';
import { SearchFilterPill } from '@/components/SearchFilterPill';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { ContentReport, ContentReportStatus, fetchContentReports, setContentReportStatus, deleteContentReport } from '@/services/moderation';
import { HatimService } from '@/services/HatimService';
import { deleteSadirvan } from '@/services/sadirvan';
import { deleteMosqueComment, parseCommentReportId } from '@/services/mosqueReviews';
import { SPACING, Theme } from '@/theme';

type Filter = ContentReportStatus | 'all';
const FILTERS: Filter[] = ['new', 'resolved', 'all'];

/** Asks before a destructive step: an alert with cancel and confirm buttons */
/** Takes the reported content down: deletes the hatim, şadırvan or mosque comment */
const deleteTarget = (report: ContentReport): Promise<unknown> => {
    if (report.type === 'sadirvan') return deleteSadirvan(report.targetId);
    if (report.type === 'mosqueComment') {
        const comment = parseCommentReportId(report.targetId);
        return comment ? deleteMosqueComment(comment.mosqueId, comment.authorId) : Promise.reject(new Error('bad target'));
    }
    return HatimService.deleteHatim(report.targetId);
};

/** Opens the reported content */
const openTarget = (navigation: any, report: ContentReport) => {
    if (report.type === 'sadirvan') navigation.navigate('SadirvanDetail', { sadirvanId: report.targetId });
    else if (report.type === 'mosqueComment') {
        const comment = parseCommentReportId(report.targetId);
        if (comment) navigation.navigate('MosqueReviewDetail', { mosqueId: comment.mosqueId });
    } else navigation.navigate('HatimDetail', { hatimId: report.targetId });
};

const confirmThen = (title: string, message: string, actionLabel: string, cancelLabel: string, onConfirm: () => void) => {
    Alert.alert(title, message, [
        { text: cancelLabel, style: 'cancel' },
        { text: actionLabel, style: 'destructive', onPress: onConfirm },
    ]);
};

/**
 * Admin list of reported hatims, şadırvans and mosque comments (App Store guideline 1.2 promises a look within 24 hours): open the hatim, mark the
 * report reviewed, take the hatim down or delete the report.
 */
export const ContentReportsList: React.FC<{ navigation: any; refreshKey: number }> = ({ navigation, refreshKey }) => {
    const { t, i18n } = useTranslation();
    const { common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const [reports, setReports] = useState<ContentReport[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [filter, setFilter] = useState<Filter>('new');
    const [busyId, setBusyId] = useState<string | null>(null);

    const load = useCallback(async () => {
        setError('');
        try {
            setReports(await fetchContentReports());
        } catch (e) {
            console.error('Error loading content reports:', e);
            setError(t('contentReports.loadError'));
        }
    }, [t]);

    useEffect(() => {
        load().finally(() => setLoading(false));
    }, [load, refreshKey]);

    const run = async (id: string, action: () => Promise<unknown>, apply: (list: ContentReport[]) => ContentReport[]) => {
        setBusyId(id);
        try {
            await action();
            setReports(apply);
        } catch (e) {
            console.error('Error updating content report:', e);
            setError(t('contentReports.updateError'));
        } finally {
            setBusyId(null);
        }
    };

    const setStatus = (report: ContentReport, status: ContentReportStatus) =>
        run(report.id, () => setContentReportStatus(report.id, status), list => list.map(r => (r.id === report.id ? { ...r, status } : r)));

    const removeReport = (report: ContentReport) =>
        confirmThen(t('contentReports.deleteReport'), t('contentReports.deleteReportConfirm'), t('contentReports.delete'), t('contentReports.cancel'), () =>
            run(report.id, () => deleteContentReport(report.id), list => list.filter(r => r.id !== report.id)),
        );

    // Deletes the hatim and closes every report about it
    const takeDown = (report: ContentReport) =>
        confirmThen(t('contentReports.takeDown'), t('contentReports.takeDownConfirm', { title: report.title }), t('contentReports.takeDown'), t('contentReports.cancel'), () =>
            run(
                report.id,
                async () => {
                    await deleteTarget(report);
                    const related = reports.filter(r => r.targetId === report.targetId && r.status !== 'resolved');
                    await Promise.all(related.map(r => setContentReportStatus(r.id, 'resolved')));
                },
                list => list.map(r => (r.targetId === report.targetId ? { ...r, status: 'resolved' } : r)),
            ),
        );

    if (loading) return <LoadingView />;

    const counts: Record<Filter, number> = {
        new: reports.filter(r => r.status !== 'resolved').length,
        resolved: reports.filter(r => r.status === 'resolved').length,
        all: reports.length,
    };
    const visible = reports.filter(r => filter === 'all' || (filter === 'resolved' ? r.status === 'resolved' : r.status !== 'resolved'));
    const locale = i18n.language === 'en' ? 'en-US' : 'tr-TR';

    return (
        <View>
            <View style={[common.rowWrap, common.mbMd]}>
                {FILTERS.map(f => (
                    <SearchFilterPill
                        key={f}
                        label={`${t(`bugReportsScreen.filter.${f}`)} (${counts[f]})`}
                        selected={filter === f}
                        onPress={() => setFilter(f)}
                    />
                ))}
            </View>

            {!!error && <Text style={styles.errorText}>{error}</Text>}

            {visible.length === 0 ? (
                <Text style={styles.emptyText}>{t('contentReports.empty')}</Text>
            ) : (
                visible.map(report => {
                    const resolved = report.status === 'resolved';
                    const busy = busyId === report.id;
                    return (
                        <View key={report.id} style={[common.sectionCardCompact, common.mbSm]}>
                            <View style={[common.rowBetween, common.mbXs]}>
                                <Text style={common.smallText}>{new Date(report.createdAt).toLocaleString(locale)}</Text>
                                <Text style={[common.badgeText, resolved ? styles.statusResolved : styles.statusNew]}>
                                    {t(`contentReports.status.${resolved ? 'resolved' : 'new'}`)}
                                </Text>
                            </View>
                            <Text style={common.smallText}>{t(`contentReports.type.${report.type === 'sadirvan' || report.type === 'mosqueComment' ? report.type : 'hatim'}`)}</Text>
                            <Text style={[common.textStrong, common.mbXs]} selectable>{report.title}</Text>
                            <Text style={common.smallText} selectable>{t('contentReports.owner', { uid: report.ownerId })}</Text>
                            <Text style={[common.smallText, common.mbSm]} selectable>
                                {report.reporterId ? t('contentReports.reporter', { uid: report.reporterId }) : t('contentReports.anonymousReporter')}
                            </Text>
                            <View style={[common.rowWrap, styles.actions]}>
                                <AppButton
                                    title={t('contentReports.openHatim')}
                                    onPress={() => openTarget(navigation, report)}
                                    variant="outline"
                                    size="small"
                                />
                                <AppButton
                                    title={resolved ? t('contentReports.reopen') : t('contentReports.markReviewed')}
                                    onPress={() => setStatus(report, resolved ? 'new' : 'resolved')}
                                    variant={resolved ? 'outline' : 'primary'}
                                    size="small"
                                    disabled={busy}
                                />
                                {!resolved && (
                                    <AppButton title={t('contentReports.takeDown')} onPress={() => takeDown(report)} variant="danger" size="small" disabled={busy} />
                                )}
                                <AppButton title={t('contentReports.delete')} onPress={() => removeReport(report)} variant="ghost" size="small" disabled={busy} />
                            </View>
                        </View>
                    );
                })
            )}
        </View>
    );
};

const createStyles = (theme: Theme, common: CommonStyles) =>
    StyleSheet.create({
        actions: {
            gap: SPACING.sm,
        },
        statusNew: {
            color: theme.error,
        },
        statusResolved: {
            color: theme.textSecondary,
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
