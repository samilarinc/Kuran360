import React, { useState } from 'react';
import { View, Text, TouchableOpacity, TextInput, Image, ActivityIndicator, Alert, useWindowDimensions } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronRight, ListVideo, MonitorPlay, Play, Plus, Trash2 } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { AppHeader } from '@/components/AppHeader';
import { useTalks } from '@/hooks/useTalks';
import { TalkSeries, TalksState, fetchSeries, formatClock, nextVideo, parseYouTubeLink, removeSeries, seriesProgress, watchedCount } from '@/services/talks';
import { createStyles } from './TalksScreen.styles';
import { screenLinkProps } from '@/navigation/webLinks';
import { guideTarget } from '@/services/guide';

interface TalksScreenProps {
    navigation: any;
}

/** The video a series continues with: the one last opened, else the first not watched */
const resumeVideo = (series: TalkSeries, state: TalksState) =>
    series.items.find(item => item.videoId === series.lastVideoId) ?? nextVideo(series, state);

/** The videos and playlists the user added from YouTube: the one last opened on top to continue, then the rest */
export const TalksScreen: React.FC<TalksScreenProps> = ({ navigation }) => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { state, update } = useTalks();
    const [link, setLink] = useState('');
    const [adding, setAdding] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [adderOpen, setAdderOpen] = useState(false);
    // Removing takes a whole video or playlist with its notes, so it lives behind Edit, not next to the player
    const [editing, setEditing] = useState(false);
    // Past phone width the resume cover lies on its side, so the picture doesn't fill the screen
    const wide = useWindowDimensions().width >= 600;

    const open = (seriesId: string) => navigation.navigate('TalkSeries', { seriesId });

    const remove = (series: TalkSeries) =>
        Alert.alert(
            // The name is the dialog's title, so it doesn't run into the fixed text under it
            series.title,
            t(series.kind === 'playlist' ? 'talks.removeMessage' : 'talks.removeMessageVideo'),
            [
                { text: t('talks.cancel'), style: 'cancel' },
                {
                    text: t('talks.remove'),
                    style: 'destructive',
                    onPress: () => {
                        // Its videos' notes and marks go too, unless another series in the list has the same video
                        update(s => removeSeries(s, series.id), true);
                        if (state && state.series.length <= 1) setEditing(false);
                    },
                },
            ],
        );

    const add = async () => {
        if (!state || adding) return;
        const parsed = parseYouTubeLink(link);
        if (!parsed) return setError(t('talks.errorLink'));
        const id = parsed.kind === 'playlist' ? parsed.id : `v:${parsed.id}`;
        // A link with a time (youtu.be/...?t=2127) continues that video from there
        const startAt = (current: typeof state) => {
            const videoId = parsed.videoId;
            if (!videoId) return current;
            return {
                ...current,
                // A playlist link that names a video opens the series on it
                series: current.series.map(s => (s.id === id && s.items.some(item => item.videoId === videoId) ? { ...s, lastVideoId: videoId } : s)),
                positions: parsed.start ? { ...current.positions, [videoId]: parsed.start } : current.positions,
            };
        };
        if (state.series.some(series => series.id === id)) {
            if (parsed.videoId) update(startAt, true);
            setLink('');
            setError(null);
            return open(id);
        }
        setAdding(true);
        setError(null);
        try {
            const series = await fetchSeries(parsed);
            update(current => startAt({ ...current, series: [series, ...current.series] }), true);
            setLink('');
            setAdderOpen(false);
            open(series.id);
        } catch (e: any) {
            setError(t(e?.message === 'notFound' ? 'talks.errorNotFound' : 'talks.errorUnavailable'));
        } finally {
            setAdding(false);
        }
    };

    /** What a series is, on its picture: a playlist its stack and video count, a single video its length */
    const renderKind = (series: TalkSeries) => {
        if (series.kind === 'playlist') {
            return (
                <View style={styles.kindBadge}>
                    <ListVideo size={16} color="#fff" />
                    <Text style={styles.kindText}>{series.items.length}</Text>
                </View>
            );
        }
        const seconds = series.items[0]?.seconds ?? 0;
        return seconds > 0 ? (
            <View style={styles.kindBadge}>
                <Text style={styles.kindText}>{formatClock(seconds)}</Text>
            </View>
        ) : null;
    };

    /** A video's picture with how far it got as a gilded strip along its bottom; framed pictures clip it to their corners */
    const renderThumb = (uri: string, share: number, style: object, series?: TalkSeries, framed = true) => (
        <View style={framed && common.thumbFrame}>
            <Image source={{ uri }} style={style} />
            {series && renderKind(series)}
            {share > 0 && (
                <View style={common.thumbStrip}>
                    <View style={[common.thumbStripFill, { width: `${Math.min(1, share) * 100}%` }]} />
                </View>
            )}
        </View>
    );

    const notesIn = (series: TalkSeries, s: TalksState) =>
        series.items.reduce((sum, item) => sum + (s.notes[item.videoId]?.length ?? 0), 0);

    /** How far a series got: watched share of a playlist, or the place in a single video */
    const seriesShare = (series: TalkSeries, s: TalksState) => {
        if (series.kind === 'playlist') return seriesProgress(series, s).share;
        const item = series.items[0];
        if (s.watched[item.videoId]) return 1;
        return item.seconds > 0 ? (s.positions[item.videoId] ?? 0) / item.seconds : 0;
    };

    const adderInput = (s: TalksState) => (
        <View style={s.series.length > 0 ? styles.adder : styles.emptyAdder}>
            {s.series.length === 0 && (
                <View style={[common.featuredMark, styles.emptyMark]}>
                    <MonitorPlay size={30} color={theme.featuredIcon} />
                </View>
            )}
            <View ref={guideTarget('talks-add')} collapsable={false} style={styles.addRow}>
                <TextInput
                    style={[common.input, styles.addInput]}
                    value={link}
                    onChangeText={text => {
                        setLink(text);
                        setError(null);
                    }}
                    placeholder={t('talks.linkPlaceholder')}
                    placeholderTextColor={theme.textSecondary}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoFocus={adderOpen}
                    keyboardType="url"
                    returnKeyType="go"
                    onSubmitEditing={add}
                    accessibilityLabel={t('talks.linkLabel')}
                />
                <TouchableOpacity
                    style={[common.button, common.buttonPrimary, styles.addButton, (!link.trim() || adding) && common.disabled]}
                    onPress={add}
                    disabled={!link.trim() || adding}
                    accessibilityRole="button"
                >
                    {adding
                        ? <ActivityIndicator size="small" color={theme.headerText} />
                        : <Text style={common.buttonTextPrimary}>{t('talks.add')}</Text>}
                </TouchableOpacity>
            </View>
            {error && <Text style={styles.error}>{error}</Text>}
            {s.series.length === 0 && <Text style={styles.emptyNote}>{t('talks.emptyNote')}</Text>}
        </View>
    );

    const renderList = (s: TalksState) => {
        const recent = editing ? undefined : s.series.filter(x => x.openedAt).sort((a, b) => (b.openedAt ?? 0) - (a.openedAt ?? 0))[0];
        const rest = s.series.filter(x => x !== recent);
        let resume: React.ReactNode = null;
        if (recent) {
            const video = resumeVideo(recent, s);
            const index = recent.items.indexOf(video);
            const at = s.positions[video.videoId];
            const place = recent.kind === 'playlist'
                ? t(at ? 'talks.resumeEpisodeAt' : 'talks.resumeEpisode', { n: index + 1, time: at ? formatClock(at) : '' })
                : at ? formatClock(at) : t('talks.resumeStart');
            // The same green cover the video plays in, so the way back in looks like where it leads
            resume = (
                <TouchableOpacity
                    ref={guideTarget('talks-resume')}
                    style={[styles.resume, wide && styles.resumeWide]}
                    onPress={() => open(recent.id)}
                    {...screenLinkProps}
                    onLongPress={() => setEditing(true)}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                >
                    {renderThumb(video.thumbnail, at && video.seconds > 0 ? at / video.seconds : 0, wide ? styles.resumeThumbWide : styles.resumeThumb, recent, false)}
                    <View style={[styles.resumeBody, wide && styles.resumeBodyWide]}>
                        <Text style={styles.resumeLabel}>{t('talks.resumeLabel')}</Text>
                        <Text style={styles.resumeTitle} numberOfLines={2}>{recent.title}</Text>
                        <View style={styles.resumePlaceRow}>
                            <Play size={14} color={theme.featuredIcon} fill={theme.featuredIcon} />
                            <Text style={styles.resumePlace}>{place}</Text>
                        </View>
                    </View>
                </TouchableOpacity>
            );
        }
        return (
            <View>
                {resume}
                {/* Edit sits on the list's own label, beside the rows it removes */}
                <View style={common.groupHeader}>
                    <Text style={common.groupHeaderLabel}>{t('talks.list')}</Text>
                    <TouchableOpacity ref={guideTarget('talks-edit')} onPress={() => setEditing(e => !e)} accessibilityRole="button" hitSlop={8}>
                        <Text style={common.groupHeaderAction}>{t(editing ? 'talks.editDone' : 'talks.edit')}</Text>
                    </TouchableOpacity>
                </View>
                {/* The rest share one quiet card, rows like a playlist's episodes, the add row last */}
                <View style={common.groupCard}>
                    {rest.map(series => {
                        const done = watchedCount(series, s);
                        const total = series.items.length;
                        const notes = notesIn(series, s);
                        const status = series.kind === 'playlist'
                            ? t('talks.progress', { done, total })
                            : t(done ? 'talks.singleWatched' : 'talks.singleVideo');
                        // While editing the row is a plain View: a disabled touchable swallows its remove button's press on web
                        const Row = editing ? View : TouchableOpacity;
                        return (
                            <Row
                                key={series.id}
                                style={[styles.row, styles.rowDivider]}
                                {...(editing ? {} : { onPress: () => open(series.id), onLongPress: () => setEditing(true), accessibilityRole: 'button' as const, ...screenLinkProps })}
                            >
                                {renderThumb(resumeVideo(series, s).thumbnail, seriesShare(series, s), styles.thumb, series)}
                                <View style={styles.rowBody}>
                                    <Text style={common.textStrong} numberOfLines={2}>{series.title}</Text>
                                    <Text style={styles.meta}>
                                        {notes > 0 ? t('talks.metaWithNotes', { status, count: notes }) : status}
                                    </Text>
                                </View>
                                {editing ? (
                                    <TouchableOpacity
                                        style={styles.removeButton}
                                        onPress={() => remove(series)}
                                        accessibilityRole="button"
                                        accessibilityLabel={`${series.title}: ${t(series.kind === 'playlist' ? 'talks.removeSeries' : 'talks.removeVideo')}`}
                                    >
                                        <Trash2 size={18} color={theme.error} />
                                    </TouchableOpacity>
                                ) : (
                                    <ChevronRight size={18} color={theme.textSecondary} />
                                )}
                            </Row>
                        );
                    })}
                    {editing ? null : adderOpen ? (
                        <View style={styles.adderInCard}>{adderInput(s)}</View>
                    ) : (
                        <TouchableOpacity ref={guideTarget('talks-add')} style={styles.adderOpen} onPress={() => setAdderOpen(true)} accessibilityRole="button">
                            <View style={styles.adderIcon}>
                                <Plus size={18} color={theme.iconPrimary} />
                            </View>
                            <Text style={styles.adderOpenText}>{t('talks.addOpen')}</Text>
                        </TouchableOpacity>
                    )}
                </View>
            </View>
        );
    };

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                title={t('talks.title')}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />
            <ScrollView
                keepPlace="visit"
                contentContainerStyle={[styles.content, state?.series.length === 0 && styles.contentEmpty]}
                keyboardShouldPersistTaps="handled"
                // iOS: the link field at the bottom of the list stays above the keyboard
                automaticallyAdjustKeyboardInsets
            >
                {!state ? (
                    <ActivityIndicator style={styles.loading} color={theme.primary} />
                ) : state.series.length === 0 ? (
                    // With nothing added yet, the link input is the whole page
                    adderInput(state)
                ) : (
                    renderList(state)
                )}
            </ScrollView>
        </SafeAreaView>
    );
};
