import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Alert, Linking, StyleSheet, TouchableOpacity, useWindowDimensions } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EllipsisVertical, Navigation, Trash2 } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { LoadingView } from '@/components/LoadingView';
import { LeafletMap } from '@/components/LeafletMap';
import { MosqueFeatureGrid } from '@/components/MosqueFeatureGrid';
import { MosqueRateSheet } from '@/components/MosqueRateSheet';
import { MosqueScoreCard } from '@/components/MosqueScoreCard';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { useRole } from '@/hooks/useRole';
import { acceptCommunityRules, blockUser, getBlockedUsers, hasAcceptedCommunityRules, reportContent } from '@/services/moderation';
import {
    commentReportId, deleteMosqueComment, EMPTY_MOSQUE_RATING, EMPTY_MOSQUE_STATS, fetchMosqueComments, fetchMosqueStatsOne,
    fetchMyMosqueReview, MosqueComment, MosqueRating, MosqueStarCriterion, MosqueStats, MyMosqueReview, osmIdFromDocId, saveMosqueReview,
} from '@/services/mosqueReviews';
import { directionsUrl, fetchMosqueByOsmId } from '@/services/places';
import { LINE_HEIGHTS, RADIUS, SPACING, Theme } from '@/theme';
import { externalLinkProps } from '@/navigation/webLinks';
import { guideTarget } from '@/services/guide';

/** From here the map stands on the left, the full height of the page, and the scores are read beside it */
const TWO_COLUMNS_FROM = 900;
const TOUCH_MIN = 44;
/** The header gives a name two lines between its buttons; about how many letters fit there */
const headerFits = (width: number) => (width - 208) / 5.3;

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
    const { isAdmin } = useRole();
    const { width } = useWindowDimensions();
    const wide = width >= TWO_COLUMNS_FROM;
    const locale = i18n.language === 'en' ? 'en-US' : 'tr-TR';

    const [place, setPlace] = useState<Place | null>(given ?? null);
    // Read once: the route object may be rebuilt on every render of the navigator
    const givenRef = useRef(given);
    const [stats, setStats] = useState<MosqueStats>(EMPTY_MOSQUE_STATS);
    const [mine, setMine] = useState<MyMosqueReview | null>(null);
    const [comments, setComments] = useState<MosqueComment[]>([]);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    /** A first rating started by tapping a star on the page */
    const [started, setStarted] = useState<{ rating: MosqueRating; comment: string } | null>(null);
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
        setComments(list.filter(c => !blocked.includes(c.authorKey)));
    }, [mosqueId, user]);

    const load = useCallback(async () => {
        setFailed(false);
        try {
            if (!givenRef.current) {
                const osmId = osmIdFromDocId(mosqueId);
                setPlace(osmId ? await fetchMosqueByOsmId(osmId) : null);
            }
            await loadReviews();
        } catch (e) {
            console.error('Error loading mosque reviews:', e);
            setFailed(true);
        } finally {
            setLoading(false);
        }
    }, [mosqueId, loadReviews]);

    useEffect(() => {
        void load();
    }, [load]);

    const retry = () => {
        setLoading(true);
        void load();
    };

    const openRating = async (criterion?: MosqueStarCriterion, value = 0) => {
        setStarted(criterion ? { rating: { ...EMPTY_MOSQUE_RATING, [criterion]: value }, comment: '' } : null);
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
                        await deleteMosqueComment(mosqueId, comment.id);
                        setComments(list => list.filter(c => c.id !== comment.id));
                        if (comment.id === mine?.commentId) setMine(m => (m ? { ...m, comment: '', commentId: null } : m));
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
        const own = comment.id === mine?.commentId;
        if (own) {
            removeComment(comment);
            return;
        }
        const report = async () => {
            try {
                await reportContent({ type: 'mosqueComment', id: commentReportId(mosqueId, comment.id), ownerId: comment.authorKey, title: comment.text });
                Alert.alert(t('moderation.reportedTitle'), t('moderation.reportedMessage'));
            } catch (e) {
                console.error('Error reporting mosque comment:', e);
                Alert.alert(t('mosqueReviews.commentMenuTitle'), t('moderation.reportError'));
            }
        };
        const block = async () => {
            await blockUser(comment.authorKey);
            setComments(list => list.filter(c => c.authorKey !== comment.authorKey));
        };
        Alert.alert(t('mosqueReviews.commentMenuTitle'), t('mosqueReviews.commentMenuMessage'), [
            { text: t('moderation.report'), onPress: report },
            { text: t('mosqueReviews.blockAuthor'), style: 'destructive', onPress: block },
            ...(isAdmin ? [{ text: t('mosqueReviews.deleteComment'), style: 'destructive' as const, onPress: () => removeComment(comment) }] : []),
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

    if (failed) {
        return (
            <SafeAreaView edges={['left', 'right']} style={common.container}>
                {header}
                <View style={common.emptyState}>
                    <Text style={[common.emptyStateText, common.mbMd]}>{t('mosqueReviews.detailLoadError')}</Text>
                    <AppButton title={t('mosqueReviews.retry')} onPress={retry} variant="outline" style={styles.retry} />
                </View>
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

    const map = (
        <View ref={guideTarget('mosque-review-detail-map')} collapsable={false} style={wide ? styles.mapWide : styles.map}>
            <LeafletMap center={place} zoom={17} markers={[{ id: mosqueId, lat: place.lat, lng: place.lng, label: place.name }]} style={common.flex1} />
            <AppButton
                title={t('mosqueReviews.directions')}
                onPress={() => Linking.openURL(directionsUrl(place))} linkProps={externalLinkProps(directionsUrl(place))}
                icon={<Navigation size={16} color={theme.headerText} />}
                style={styles.directions}
            />
        </View>
    );

    const reviews = (
        <>
            <View ref={guideTarget('mosque-review-detail-score')} collapsable={false}>
                <MosqueScoreCard stats={stats} locale={locale} rated={!!mine} onRate={openRating} />
            </View>
            <View ref={guideTarget('mosque-review-detail-features')} collapsable={false}>
                <MosqueFeatureGrid stats={stats} />
            </View>
            {comments.length > 0 && (
                <View style={common.groupCard}>
                    <View style={[common.listRow, common.rowBetween]}>
                        <Text style={common.textStrong} accessibilityRole="header">{t('mosqueReviews.comments')}</Text>
                        <Text style={common.smallText}>{comments.length.toLocaleString(locale)}</Text>
                    </View>
                    {comments.map(comment => {
                        const own = comment.id === mine?.commentId;
                        const Icon = own ? Trash2 : EllipsisVertical;
                        return (
                            <View key={comment.id} style={[styles.comment, common.listRowDivider]}>
                                <View style={[common.flex1, common.gapXs]}>
                                    {own && <Text style={styles.own}>{t('mosqueReviews.yourComment')}</Text>}
                                    <Text style={[common.text, styles.commentText]} selectable>{comment.text}</Text>
                                    {!!comment.updatedAt && (
                                        <Text style={common.smallText}>
                                            {new Date(comment.updatedAt).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })}
                                        </Text>
                                    )}
                                </View>
                                <TouchableOpacity
                                    style={styles.commentMenu}
                                    onPress={() => openCommentMenu(comment)}
                                    accessibilityRole="button"
                                    accessibilityLabel={t(own ? 'mosqueReviews.deleteComment' : 'mosqueReviews.commentMenuTitle')}
                                >
                                    <Icon size={18} color={theme.textSecondary} />
                                </TouchableOpacity>
                            </View>
                        );
                    })}
                </View>
            )}
        </>
    );

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            {header}
            {wide ? (
                <View style={styles.columns}>
                    {map}
                    <ScrollView style={common.flex1} contentContainerStyle={styles.side}>{reviews}</ScrollView>
                </View>
            ) : (
                <ScrollView keepPlace="visit" contentContainerStyle={styles.content}>
                    {place.name.length > headerFits(width) && <Text style={[common.title, common.mb0]}>{place.name}</Text>}
                    {map}
                    {reviews}
                </ScrollView>
            )}

            <MosqueRateSheet visible={sheetVisible} initial={mine ?? started} saving={saving} onClose={() => setSheetVisible(false)} onSave={save} />
        </SafeAreaView>
    );
};

const createStyles = (theme: Theme, _common: CommonStyles) =>
    StyleSheet.create({
        // The cards ask for the width: a narrower margin than the lists' on phones
        content: {
            width: '100%',
            maxWidth: 640,
            alignSelf: 'center',
            padding: SPACING.md,
            paddingBottom: SPACING.lg,
            gap: SPACING.md,
        },
        columns: {
            flex: 1,
            flexDirection: 'row',
            width: '100%',
            maxWidth: 1160,
            alignSelf: 'center',
            paddingLeft: SPACING.lg,
        },
        side: {
            padding: SPACING.lg,
            gap: SPACING.md,
        },
        map: {
            height: 168,
            borderRadius: RADIUS.lg,
            borderWidth: 1,
            borderColor: theme.border,
            overflow: 'hidden',
        },
        mapWide: {
            flex: 1,
            marginVertical: SPACING.lg,
            borderRadius: RADIUS.lg,
            borderWidth: 1,
            borderColor: theme.border,
            overflow: 'hidden',
        },
        // Bottom left: the map's attribution stands on the right
        directions: {
            position: 'absolute',
            left: SPACING.sm + SPACING.xs,
            bottom: SPACING.sm + SPACING.xs,
            minHeight: TOUCH_MIN,
            outlineColor: theme.accent,
            outlineOffset: 2,
        },
        retry: {
            minHeight: TOUCH_MIN,
        },
        comment: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            paddingLeft: SPACING.md,
            paddingVertical: SPACING.sm + SPACING.xs,
        },
        commentText: {
            lineHeight: LINE_HEIGHTS.medium,
        },
        own: {
            fontSize: 12,
            fontWeight: '600',
            color: theme.accent,
        },
        commentMenu: {
            width: TOUCH_MIN,
            height: TOUCH_MIN,
            marginTop: -SPACING.sm,
            marginHorizontal: SPACING.xs,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: RADIUS.sm,
            outlineColor: theme.accent,
        },
    });
