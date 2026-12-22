import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Alert, Linking, StyleSheet } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EllipsisVertical, Navigation } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { LoadingView } from '@/components/LoadingView';
import { LeafletMap } from '@/components/LeafletMap';
import { MosqueRateSheet } from '@/components/MosqueRateSheet';
import { RowIconButton } from '@/components/RowIconButton';
import { StarRating } from '@/components/StarRating';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { isAdminUid } from '@/constants/admin';
import { acceptCommunityRules, blockUser, getBlockedUsers, hasAcceptedCommunityRules, reportContent } from '@/services/moderation';
import {
    commentReportId, criterionAverage, deleteMosqueComment, EMPTY_MOSQUE_STATS, fetchMosqueComments, fetchMosqueStatsOne, fetchMyMosqueReview,
    MOSQUE_FEATURES, MOSQUE_STAR_CRITERIA, MosqueComment, MosqueRating, mosqueFeatureVerdict, mosqueOverallAverage, MosqueStats,
    MyMosqueReview, osmIdFromDocId, saveMosqueReview,
} from '@/services/mosqueReviews';
import { directionsUrl, fetchMosqueByOsmId } from '@/services/places';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';

interface Place {
    name: string;
    lat: number;
    lng: number;
}

interface MosqueReviewDetailScreenProps {
    navigation: any;
    /** mosque: name and position when opened from the list; a link only carries the id and looks them up */
    route: { params: { mosqueId: string; mosque?: Place } };
}

/** One mosque: where it is, its scores and features, the user's own review and everyone's comments */
export const MosqueReviewDetailScreen: React.FC<MosqueReviewDetailScreenProps> = ({ navigation, route }) => {
    const { mosqueId, mosque: given } = route.params;
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { user } = useAuth();
    const locale = i18n.language === 'en' ? 'en-US' : 'tr-TR';

    const [place, setPlace] = useState<Place | null>(given ?? null);
    // Read once: the route object may be rebuilt on every render of the navigator
    const givenRef = useRef(given);
    const [stats, setStats] = useState<MosqueStats>(EMPTY_MOSQUE_STATS);
    const [mine, setMine] = useState<MyMosqueReview | null>(null);
    const [comments, setComments] = useState<MosqueComment[]>([]);
    const [loading, setLoading] = useState(true);
    const [sheetVisible, setSheetVisible] = useState(false);
    const [saving, setSaving] = useState(false);

    const loadReviews = useCallback(async () => {
        const [found, own, list, blocked] = await Promise.all([
            fetchMosqueStatsOne(mosqueId),
            user ? fetchMyMosqueReview(mosqueId, user.uid).catch(() => null) : Promise.resolve(null),
            fetchMosqueComments(mosqueId).catch(() => [] as MosqueComment[]),
            getBlockedUsers(),
        ]);
        setStats(found ?? EMPTY_MOSQUE_STATS);
        setMine(own);
        setComments(list.filter(c => !blocked.includes(c.authorId)));
    }, [mosqueId, user]);

    useEffect(() => {
        (async () => {
            try {
                if (!givenRef.current) {
                    const osmId = osmIdFromDocId(mosqueId);
                    setPlace(osmId ? await fetchMosqueByOsmId(osmId) : null);
                }
                await loadReviews();
            } catch (e) {
                console.error('Error loading mosque reviews:', e);
            } finally {
                setLoading(false);
            }
        })();
    }, [mosqueId, loadReviews]);

    const format = (value: number) => value.toLocaleString(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 });

    const openRating = async () => {
        if (!user) {
            Alert.alert(t('mosqueReviews.rate'), t('mosqueReviews.signInRequired'), [
                { text: t('mosqueReviews.cancel'), style: 'cancel' },
                { text: t('mosqueReviews.signIn'), onPress: () => navigation.navigate('Profile') },
            ]);
            return;
        }
        if (await hasAcceptedCommunityRules()) {
            setSheetVisible(true);
            return;
        }
        Alert.alert(t('moderation.rulesTitle'), t('moderation.rulesMessage'), [
            { text: t('mosqueReviews.cancel'), style: 'cancel' },
            { text: t('moderation.rulesAccept'), onPress: () => acceptCommunityRules().finally(() => setSheetVisible(true)) },
        ]);
    };

    const save = async (rating: MosqueRating, comment: string) => {
        if (!user) return;
        setSaving(true);
        try {
            await saveMosqueReview(mosqueId, user.uid, rating, comment);
            setSheetVisible(false);
            await loadReviews();
        } catch (e: any) {
            console.error('Error saving mosque review:', e);
            const key = e?.message === 'limit' ? 'limitError' : e?.message === 'too-soon' ? 'tooSoonError' : 'saveError';
            Alert.alert(t('mosqueReviews.rate'), t(`mosqueReviews.${key}`));
        } finally {
            setSaving(false);
        }
    };

    const removeComment = (comment: MosqueComment) => {
        Alert.alert(t('mosqueReviews.deleteComment'), t('mosqueReviews.deleteCommentConfirm'), [
            { text: t('mosqueReviews.cancel'), style: 'cancel' },
            {
                text: t('mosqueReviews.deleteComment'),
                style: 'destructive',
                onPress: async () => {
                    try {
                        await deleteMosqueComment(mosqueId, comment.authorId);
                        setComments(list => list.filter(c => c.authorId !== comment.authorId));
                        if (comment.authorId === user?.uid) setMine(m => (m ? { ...m, comment: '' } : m));
                    } catch (e) {
                        console.error('Error deleting mosque comment:', e);
                        Alert.alert(t('mosqueReviews.deleteComment'), t('mosqueReviews.deleteError'));
                    }
                },
            },
        ]);
    };

    // Report a comment or block its author (App Store guideline 1.2); its author and the admin may delete it
    const openCommentMenu = (comment: MosqueComment) => {
        const own = comment.authorId === user?.uid;
        if (own) {
            removeComment(comment);
            return;
        }
        const report = async () => {
            try {
                await reportContent({ type: 'mosqueComment', id: commentReportId(mosqueId, comment.authorId), ownerId: comment.authorId, title: comment.text });
                Alert.alert(t('moderation.reportedTitle'), t('moderation.reportedMessage'));
            } catch (e) {
                console.error('Error reporting mosque comment:', e);
                Alert.alert(t('mosqueReviews.commentMenuTitle'), t('moderation.reportError'));
            }
        };
        const block = async () => {
            await blockUser(comment.authorId);
            setComments(list => list.filter(c => c.authorId !== comment.authorId));
        };
        Alert.alert(t('mosqueReviews.commentMenuTitle'), t('mosqueReviews.commentMenuMessage'), [
            { text: t('moderation.report'), onPress: report },
            { text: t('mosqueReviews.blockAuthor'), style: 'destructive', onPress: block },
            ...(isAdminUid(user?.uid) ? [{ text: t('mosqueReviews.deleteComment'), style: 'destructive' as const, onPress: () => removeComment(comment) }] : []),
            { text: t('mosqueReviews.cancel'), style: 'cancel' },
        ]);
    };

    const header = (
        <AppHeader
            title={place?.name ?? t('mosqueReviews.title')}
            showBackButton
            onBackPress={() => navigation.goBack()}
            showHomeButton
            onHomePress={() => navigation.navigate('Main')}
        />
    );

    if (loading) {
        return (
            <SafeAreaView edges={['left', 'right']} style={common.container}>
                {header}
                <LoadingView />
            </SafeAreaView>
        );
    }

    if (!place) {
        return (
            <SafeAreaView edges={['left', 'right']} style={common.container}>
                {header}
                <View style={common.emptyState}>
                    <Text style={common.emptyStateText}>{t('mosqueReviews.notFound')}</Text>
                </View>
            </SafeAreaView>
        );
    }

    const overall = mosqueOverallAverage(stats);

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            {header}
            <ScrollView contentContainerStyle={[common.listContent, styles.content]}>
                <LeafletMap center={place} zoom={17} markers={[{ id: mosqueId, lat: place.lat, lng: place.lng, label: place.name }]} style={styles.map} />

                <View style={common.sectionCardCompact}>
                    <Text style={[common.title, common.mbXs]}>{place.name}</Text>
                    {stats.count ? (
                        <View style={[common.row, common.gapSm]}>
                            <Text style={styles.score}>{format(overall)}</Text>
                            <StarRating value={overall} size={18} />
                            <Text style={common.smallText}>{t('mosqueReviews.ratingCount', { count: stats.count })}</Text>
                        </View>
                    ) : (
                        <Text style={common.smallText}>{t('mosqueReviews.noRatings')}</Text>
                    )}
                </View>

                {stats.count > 0 && (
                    <View style={common.sectionCardCompact}>
                        {MOSQUE_STAR_CRITERIA.map(criterion => {
                            const count = stats[`${criterion}Count`];
                            return (
                                <View key={criterion} style={[common.rowBetween, styles.line]}>
                                    <Text style={common.text}>{t(`mosqueReviews.criteria.${criterion}`)}</Text>
                                    {count ? (
                                        <View style={[common.row, common.gapSm]}>
                                            <StarRating value={criterionAverage(stats, criterion)} />
                                            <Text style={common.smallText}>{format(criterionAverage(stats, criterion))}</Text>
                                        </View>
                                    ) : (
                                        <Text style={[common.textStrong, styles.unknown]}>—</Text>
                                    )}
                                </View>
                            );
                        })}
                        {MOSQUE_FEATURES.map(feature => {
                            const verdict = mosqueFeatureVerdict(stats, feature);
                            return (
                                <View key={feature} style={[common.rowBetween, styles.line]}>
                                    <Text style={common.text}>{t(`mosqueReviews.features.${feature}`)}</Text>
                                    <Text style={[common.textStrong, verdict === null && styles.unknown]}>
                                        {verdict === null ? '—' : t(verdict ? 'mosqueReviews.yes' : 'mosqueReviews.no')}
                                    </Text>
                                </View>
                            );
                        })}
                    </View>
                )}

                <View style={[common.rowWrap, styles.actions]}>
                    <AppButton
                        title={t('mosqueReviews.directions')}
                        onPress={() => Linking.openURL(directionsUrl(place))}
                        icon={<Navigation size={16} color={theme.headerText} />}
                    />
                    <AppButton title={t(mine ? 'mosqueReviews.updateRating' : 'mosqueReviews.rate')} onPress={openRating} variant="outline" />
                </View>

                {comments.length > 0 && (
                    <View style={common.sectionCardCompact}>
                        <Text style={[common.sectionLabel, common.mbXs]}>{t('mosqueReviews.comments')}</Text>
                        {comments.map((comment, index) => (
                            <View key={comment.authorId} style={[styles.comment, index > 0 && styles.commentDivider]}>
                                <View style={common.flex1}>
                                    <Text style={common.smallText}>
                                        {comment.authorId === user?.uid ? `${t('mosqueReviews.yourComment')} · ` : ''}
                                        {comment.updatedAt ? new Date(comment.updatedAt).toLocaleDateString(locale) : ''}
                                    </Text>
                                    <Text style={common.text} selectable>{comment.text}</Text>
                                </View>
                                <RowIconButton
                                    icon={EllipsisVertical}
                                    onPress={() => openCommentMenu(comment)}
                                    accessibilityLabel={t(comment.authorId === user?.uid ? 'mosqueReviews.deleteComment' : 'mosqueReviews.commentMenuTitle')}
                                    color={theme.textSecondary}
                                />
                            </View>
                        ))}
                    </View>
                )}
            </ScrollView>

            <MosqueRateSheet visible={sheetVisible} initial={mine} saving={saving} onClose={() => setSheetVisible(false)} onSave={save} />
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme, _common: CommonStyles) =>
    StyleSheet.create({
        content: {
            gap: SPACING.md,
        },
        map: {
            height: 200,
            borderRadius: RADIUS.md,
        },
        score: {
            fontSize: FONT_SIZES.xlarge,
            fontWeight: '700',
            color: theme.text,
        },
        line: {
            paddingVertical: SPACING.xs + 2,
        },
        unknown: {
            color: theme.textSecondary,
        },
        actions: {
            gap: SPACING.sm,
            alignItems: 'center',
        },
        comment: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: SPACING.sm,
            paddingVertical: SPACING.sm,
        },
        commentDivider: {
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: theme.border,
        },
    });
