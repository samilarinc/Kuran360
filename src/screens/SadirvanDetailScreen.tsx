import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Alert, Linking, StyleSheet } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Landmark, Navigation } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '@/components/AppHeader';
import { AppButton } from '@/components/AppButton';
import { LoadingView } from '@/components/LoadingView';
import { LeafletMap } from '@/components/LeafletMap';
import { SadirvanRateSheet } from '@/components/SadirvanRateSheet';
import { SadirvanRenameModal } from '@/components/SadirvanRenameModal';
import { StarRating } from '@/components/StarRating';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, useThemedStyles, CommonStyles } from '@/contexts/ThemeContext';
import { useRole } from '@/hooks/useRole';
import { blockUser, reportContent } from '@/services/moderation';
import {
    criterionScore, deleteSadirvan, directionsUrl, FEATURES, featureVerdict, fetchMyRating, fetchSadirvan, isSadirvanCreator, overallScore,
    rateSadirvan, renameSadirvan, Sadirvan, SadirvanRating, STAR_CRITERIA,
} from '@/services/sadirvan';
import { FONT_SIZES, RADIUS, SPACING, Theme } from '@/theme';
import { externalLinkProps } from '@/navigation/webLinks';
import { guideTarget } from '@/services/guide';

interface SadirvanDetailScreenProps {
    navigation: any;
    route: { params: { sadirvanId: string; rate?: boolean } };
}

/** One şadırvan: where it is, its scores and features, and the user's own rating */
export const SadirvanDetailScreen: React.FC<SadirvanDetailScreenProps> = ({ navigation, route }) => {
    const { sadirvanId, rate } = route.params;
    const { t, i18n } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { user } = useAuth();
    const { isAdmin } = useRole();
    const locale = i18n.language === 'en' ? 'en-US' : 'tr-TR';

    const [sadirvan, setSadirvan] = useState<Sadirvan | null>(null);
    const [myRating, setMyRating] = useState<SadirvanRating | null>(null);
    const [loading, setLoading] = useState(true);
    const [sheetVisible, setSheetVisible] = useState(false);
    const [saving, setSaving] = useState(false);
    const [renameVisible, setRenameVisible] = useState(false);
    const [renaming, setRenaming] = useState(false);
    const [isCreator, setIsCreator] = useState(false);

    const load = useCallback(async () => {
        try {
            const [found, mine, added] = await Promise.all([
                fetchSadirvan(sadirvanId),
                user ? fetchMyRating(sadirvanId, user.uid).catch(() => null) : Promise.resolve(null),
                user ? isSadirvanCreator(sadirvanId, user.uid) : Promise.resolve(false),
            ]);
            setSadirvan(found);
            setMyRating(mine);
            setIsCreator(added);
            return found;
        } catch (e) {
            console.error('Error loading şadırvan:', e);
            return null;
        } finally {
            setLoading(false);
        }
    }, [sadirvanId, user]);

    useEffect(() => {
        void load().then(found => {
            // Right after adding one, the rating sheet opens by itself
            if (found && rate && user) setSheetVisible(true);
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [load]);

    const format = (value: number) => value.toLocaleString(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 });

    const openRating = () => {
        if (!user) {
            Alert.alert(t('sadirvan.rate'), t('sadirvan.signInRequired'), [
                { text: t('sadirvan.cancel'), style: 'cancel' },
                { text: t('sadirvan.signIn'), onPress: () => navigation.navigate('Profile') },
            ]);
            return;
        }
        setSheetVisible(true);
    };

    const save = async (rating: SadirvanRating) => {
        if (!user) return;
        setSaving(true);
        try {
            await rateSadirvan(sadirvanId, user.uid, rating);
            setSheetVisible(false);
            await load();
        } catch (e) {
            console.error('Error rating şadırvan:', e);
            Alert.alert(t('sadirvan.rate'), t('sadirvan.rateError'));
        } finally {
            setSaving(false);
        }
    };

    const rename = async (name: string) => {
        setRenaming(true);
        try {
            await renameSadirvan(sadirvanId, name);
            setRenameVisible(false);
            await load();
        } catch (e) {
            console.error('Error renaming şadırvan:', e);
            Alert.alert(t('sadirvan.rename'), t('sadirvan.renameError'));
        } finally {
            setRenaming(false);
        }
    };

    const remove = () => {
        Alert.alert(t('sadirvan.delete'), t('sadirvan.deleteConfirm'), [
            { text: t('sadirvan.cancel'), style: 'cancel' },
            {
                text: t('sadirvan.delete'),
                style: 'destructive',
                onPress: async () => {
                    try {
                        await deleteSadirvan(sadirvanId);
                        // A page opened from a link has nothing to go back to on web; it then shows the deleted state
                        setSadirvan(null);
                        setMyRating(null);
                        navigation.goBack();
                    } catch (e) {
                        console.error('Error deleting şadırvan:', e);
                        Alert.alert(t('sadirvan.delete'), t('sadirvan.deleteError'));
                    }
                },
            },
        ]);
    };

    // Report the şadırvan or block whoever added it (App Store guideline 1.2)
    const openReportMenu = () => {
        if (!sadirvan) return;
        const report = async () => {
            try {
                await reportContent({ type: 'sadirvan', id: sadirvan.id, ownerId: sadirvan.authorKey, title: sadirvan.name });
                Alert.alert(t('moderation.reportedTitle'), t('moderation.reportedMessage'));
            } catch (e) {
                console.error('Error reporting şadırvan:', e);
                Alert.alert(t('sadirvan.menuTitle'), t('moderation.reportError'));
            }
        };
        const block = async () => {
            await blockUser(sadirvan.authorKey);
            navigation.goBack();
        };
        Alert.alert(t('sadirvan.menuTitle'), t('sadirvan.menuMessage'), [
            { text: t('moderation.report'), onPress: report },
            ...(sadirvan.authorKey ? [{ text: t('sadirvan.blockCreator'), style: 'destructive' as const, onPress: block }] : []),
            { text: t('sadirvan.cancel'), style: 'cancel' },
        ]);
    };

    const header = (
        <AppHeader
            title={sadirvan?.name ?? t('sadirvan.title')}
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

    if (!sadirvan) {
        return (
            <SafeAreaView edges={['left', 'right']} style={common.container}>
                {header}
                <View style={common.emptyState}>
                    <Text style={common.emptyStateText}>{t('sadirvan.notFound')}</Text>
                </View>
            </SafeAreaView>
        );
    }

    const { stats } = sadirvan;
    const overall = overallScore(stats, false);
    const women = overallScore(stats, true);
    const summary = ({ average, count }: typeof overall) => (
        <View style={[common.row, common.gapSm]}>
            <Text style={styles.score}>{format(average)}</Text>
            <StarRating value={average} size={18} />
            <Text style={common.smallText}>{t('sadirvan.ratingCount', { count })}</Text>
        </View>
    );
    const criteria = (ofWomen: boolean) => STAR_CRITERIA.map(criterion => {
        const { average } = criterionScore(stats, criterion, ofWomen);
        return (
            <View key={criterion} style={[common.rowBetween, styles.line]}>
                <Text style={common.text}>{t(`sadirvan.criteria.${criterion}`)}</Text>
                <View style={[common.row, common.gapSm]}>
                    <StarRating value={average} />
                    <Text style={common.smallText}>{format(average)}</Text>
                </View>
            </View>
        );
    });
    const canDelete = isCreator || isAdmin;

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            {header}
            <ScrollView keepPlace="visit" contentContainerStyle={[common.listContent, styles.content]}>
                <LeafletMap center={sadirvan} zoom={17} markers={[{ id: sadirvan.id, lat: sadirvan.lat, lng: sadirvan.lng, label: sadirvan.name }]} style={styles.map} />

                <View style={common.sectionCardCompact}>
                    <Text style={[common.title, common.mbXs]}>{sadirvan.name}</Text>
                    {sadirvan.mosque && (
                        <View style={[common.row, common.gapXs, common.mbSm]}>
                            <Landmark size={14} color={theme.textSecondary} />
                            <Text style={common.smallText}>{sadirvan.mosque.name}</Text>
                        </View>
                    )}
                    {stats.count ? (
                        summary(overall)
                    ) : (
                        <Text style={common.smallText}>{t('sadirvan.noRatings')}</Text>
                    )}
                </View>

                {stats.count > 0 && (
                    <View ref={guideTarget('sadirvan-detail-scores')} collapsable={false} style={common.sectionCardCompact}>
                        {criteria(false)}
                        {FEATURES.map(feature => {
                            const verdict = featureVerdict(stats, feature);
                            return (
                                <View key={feature} style={[common.rowBetween, styles.line]}>
                                    <Text style={common.text}>{t(`sadirvan.features.${feature}`)}</Text>
                                    <Text style={[common.textStrong, verdict === null && styles.unknown]}>
                                        {verdict === null ? '—' : t(verdict ? 'sadirvan.yes' : 'sadirvan.no')}
                                    </Text>
                                </View>
                            );
                        })}
                    </View>
                )}

                {women.count > 0 && (
                    <View style={common.sectionCardCompact}>
                        <Text style={[common.textStrong, common.mbXs]}>{t('sadirvan.filters.women')}</Text>
                        {summary(women)}
                        {criteria(true)}
                    </View>
                )}

                <View ref={guideTarget('sadirvan-detail-actions')} collapsable={false} style={[common.rowWrap, styles.actions]}>
                    <AppButton
                        title={t('sadirvan.directions')}
                        onPress={() => Linking.openURL(directionsUrl(sadirvan))} linkProps={externalLinkProps(directionsUrl(sadirvan))}
                        icon={<Navigation size={16} color={theme.headerText} />}
                    />
                    <AppButton title={t(myRating ? 'sadirvan.updateRating' : 'sadirvan.rate')} onPress={openRating} variant="outline" />
                    {canDelete && <AppButton title={t('sadirvan.rename')} onPress={() => setRenameVisible(true)} variant="ghost" size="small" />}
                    {canDelete && <AppButton title={t('sadirvan.delete')} onPress={remove} variant="danger" size="small" />}
                    {!isCreator && <AppButton title={t('moderation.report')} onPress={openReportMenu} variant="ghost" size="small" />}
                </View>
            </ScrollView>

            <SadirvanRateSheet visible={sheetVisible} initial={myRating} saving={saving} onClose={() => setSheetVisible(false)} onSave={save} />
            <SadirvanRenameModal visible={renameVisible} name={sadirvan.name} saving={renaming} onClose={() => setRenameVisible(false)} onSave={rename} />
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
    });
