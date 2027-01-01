import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, TextInput, Image, Alert, ActivityIndicator, Linking, useWindowDimensions } from 'react-native';
import { ScrollView } from '@/components/Scrollable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Check, ExternalLink, Plus, RefreshCw, SkipForward, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { AppHeader } from '@/components/AppHeader';
import { YouTubePlayer, type YouTubePlayerHandle } from '@/components/YouTubePlayer';
import { useTalks } from '@/hooks/useTalks';
import { TalkNote, fetchSeries, formatClock, nextVideo, seriesProgress } from '@/services/talks';
import { externalLinkProps } from '@/navigation/webLinks';
import { guideTarget } from '@/services/guide';
import { createStyles } from './TalkSeriesScreen.styles';

interface TalkSeriesScreenProps {
    navigation: any;
    seriesId: string;
}

// Where a video was left is saved at most this often while it plays
const POSITION_EVERY_S = 10;
// Past this many videos a segment per video gets too thin to read: the bar turns into one plain fill
const MAX_SEGMENTS = 60;
// From this width (desktop web) the notes sit beside the player instead of under it
const TWO_COLUMNS_FROM = 1024;


/** One series: the player, the notes of the video playing and the list of its videos with what was watched */
export const TalkSeriesScreen: React.FC<TalkSeriesScreenProps> = ({ navigation, seriesId }) => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { state, update } = useTalks();
    const player = useRef<YouTubePlayerHandle>(null);
    // Videos the player refused (embedding turned off by the owner), found while playing a playlist
    const [refused, setRefused] = useState<Set<string>>(() => new Set());
    const time = useRef(0);
    const savedAt = useRef(0);
    const [videoId, setVideoId] = useState<string | null>(null);
    const [noteText, setNoteText] = useState('');
    // Where the player is, for the notebook's next line; null until it plays (the saved place stands in)
    const [now, setNow] = useState<number | null>(null);
    const [refreshing, setRefreshing] = useState(false);
    const wide = useWindowDimensions().width >= TWO_COLUMNS_FROM;

    const series = state?.series.find(s => s.id === seriesId);

    // Open on the video last watched, else the first one not watched
    useEffect(() => {
        if (series && state && !videoId) {
            setVideoId(series.lastVideoId ?? nextVideo(series, state).videoId);
            update(s => ({ ...s, series: s.series.map(x => (x.id === series.id ? { ...x, openedAt: Date.now() } : x)) }));
        }
    }, [series, state, videoId, update]);

    const header = (
        <AppHeader
            // A long video or series name has no room in the header, on phones above all: it sits under the player
            title={t('talks.title')}
            showBackButton={true}
            onBackPress={() => navigation.goBack()}
            showHomeButton={true}
            onHomePress={() => navigation.navigate('Main')}
        />
    );

    if (!state) return <SafeAreaView edges={['left', 'right']} style={common.container}>{header}</SafeAreaView>;
    if (!series) {
        return (
            <SafeAreaView edges={['left', 'right']} style={common.container}>
                <AppHeader title={t('talks.title')} showBackButton onBackPress={() => navigation.navigate('Talks')} />
                <Text style={[common.text, common.textCenter, styles.missing]}>{t('talks.missing')}</Text>
            </SafeAreaView>
        );
    }

    const index = Math.max(0, series.items.findIndex(item => item.videoId === videoId));
    const current = series.items[index];
    const notes = [...(state.notes[current.videoId] ?? [])].sort((a, b) => a.at - b.at);
    const watched = !!state.watched[current.videoId];
    const isPlaylist = series.kind === 'playlist';

    const play = (id: string) => {
        time.current = state.positions[id] ?? 0;
        // The save throttle counts from where this video starts, not from where the last one was
        savedAt.current = time.current;
        setNow(null);
        setVideoId(id);
        update(s => ({ ...s, series: s.series.map(x => (x.id === series.id ? { ...x, lastVideoId: id, openedAt: Date.now() } : x)) }));
    };

    const setWatched = (id: string, on: boolean) =>
        update(s => {
            const next = { ...s.watched };
            if (on) next[id] = Date.now();
            else delete next[id];
            return { ...s, watched: next };
        });

    const onTime = (seconds: number) => {
        time.current = seconds;
        setNow(Math.floor(seconds));
        if (Math.abs(seconds - savedAt.current) < POSITION_EVERY_S) return;
        savedAt.current = seconds;
        update(s => ({ ...s, positions: { ...s.positions, [current.videoId]: Math.floor(seconds) } }));
    };

    const onEnded = () => {
        update(s => {
            const positions = { ...s.positions };
            delete positions[current.videoId];
            return { ...s, watched: { ...s.watched, [current.videoId]: Date.now() }, positions };
        }, true);
        const following = series.items[index + 1];
        if (following) play(following.videoId);
    };

    const addNote = () => {
        const text = noteText.trim();
        if (!text) return;
        const note: TalkNote = { id: String(Date.now()), at: Math.floor(time.current), text, createdAt: Date.now() };
        update(s => ({ ...s, notes: { ...s.notes, [current.videoId]: [...(s.notes[current.videoId] ?? []), note] } }), true);
        setNoteText('');
    };

    // The note at or just before the moment playing: the notebook marks it as the video moves
    const noteTime = now ?? state.positions[current.videoId] ?? 0;
    const activeNoteId = now === null ? null : [...notes].reverse().find(note => note.at <= now)?.id ?? null;

    /** Share of a video watched so far, for the strip under its picture */
    const leftShare = (videoId: string, seconds: number) => {
        const at = state.positions[videoId];
        return at && seconds > 0 && !state.watched[videoId] ? Math.min(1, at / seconds) : 0;
    };

    /** The episode card's header: the share of the playlist's running time watched, beside it videos done and the time still ahead */
    const renderProgress = () => {
        const progress = seriesProgress(series, state);
        const percent = Math.round(progress.share * 100);
        const hours = progress.left !== null ? Math.floor(progress.left / 3600) : 0;
        const minutes = progress.left !== null ? Math.round((progress.left % 3600) / 60) : 0;
        return (
            <View style={styles.progress} accessible accessibilityLabel={t('talks.progressA11y', { percent, done: progress.done, count: progress.count })}>
                <View style={styles.progressRow}>
                    <Text style={styles.progressPercent}>{t('talks.progressPercent', { percent })}</Text>
                    {/* Stacked beside the number, so neither line wraps at phone width */}
                    <View style={common.flex1}>
                        <Text style={styles.progressText}>{t('talks.progressDone', { done: progress.done, count: progress.count })}</Text>
                        {progress.left !== null && progress.left > 0 && (
                            <Text style={styles.progressLeft}>
                                {hours > 0 ? t('talks.leftHours', { hours, minutes }) : t('talks.leftMinutes', { minutes: Math.max(1, minutes) })}
                            </Text>
                        )}
                    </View>
                </View>
                {series.items.length <= MAX_SEGMENTS ? (
                    // The bar is the playlist: one segment per video, as wide as its running time
                    <View style={styles.segments}>
                        {series.items.map(item => {
                            const fill = state.watched[item.videoId] ? 1 : leftShare(item.videoId, item.seconds);
                            return (
                                <View
                                    key={item.videoId}
                                    style={[styles.segment, { flexGrow: item.seconds > 0 ? item.seconds : 1 }, item.videoId === current.videoId && styles.segmentPlaying]}
                                >
                                    {fill > 0 && <View style={[styles.progressFill, { width: `${fill * 100}%` }]} />}
                                </View>
                            );
                        })}
                    </View>
                ) : (
                    <View style={styles.progressBar}>
                        <View style={[styles.progressFill, { width: `${percent}%` }]} />
                    </View>
                )}
            </View>
        );
    };

    const deleteNote = (id: string) =>
        update(s => ({ ...s, notes: { ...s.notes, [current.videoId]: (s.notes[current.videoId] ?? []).filter(n => n.id !== id) } }), true);

    const refresh = async () => {
        setRefreshing(true);
        try {
            const fresh = await fetchSeries({ kind: 'playlist', id: series.id });
            update(s => ({
                ...s,
                series: s.series.map(x => (x.id === series.id ? { ...x, title: fresh.title, items: fresh.items, complete: fresh.complete } : x)),
            }), true);
        } catch {
            Alert.alert(t('talks.title'), t('talks.errorUnavailable'));
        } finally {
            setRefreshing(false);
        }
    };

    // The cover: the player and what plays, bound in the app's ink green
    const cover = (
        <View style={styles.cover}>
            {current.embeddable === false || refused.has(current.videoId) ? (
                // YouTube only plays it on its own site: open it there, from where it was left
                <View style={[styles.player, styles.blocked]}>
                    {!!current.thumbnail && <Image source={{ uri: current.thumbnail }} style={styles.blockedImage} blurRadius={4} />}
                    <View style={styles.blockedShade} />
                    <Text style={styles.blockedText}>{t('talks.notEmbeddable')}</Text>
                    <TouchableOpacity
                        style={styles.blockedButton}
                        onPress={() => Linking.openURL(`https://www.youtube.com/watch?v=${current.videoId}&t=${Math.floor(state.positions[current.videoId] ?? 0)}s`)} {...externalLinkProps(`https://www.youtube.com/watch?v=${current.videoId}&t=${Math.floor(state.positions[current.videoId] ?? 0)}s`)}
                        accessibilityRole="link"
                    >
                        <ExternalLink size={18} color={theme.featuredText} />
                        <Text style={styles.blockedButtonText}>{t('talks.openOnYouTube')}</Text>
                    </TouchableOpacity>
                </View>
            ) : (
                <YouTubePlayer
                    ref={player}
                    videoId={current.videoId}
                    start={state.positions[current.videoId] ?? 0}
                    onTime={onTime}
                    onEnded={onEnded}
                    onError={code => {
                        if (code === 101 || code === 150) setRefused(prev => new Set(prev).add(current.videoId));
                    }}
                    style={styles.player}
                />
            )}

            {/* The video playing */}
            <View style={styles.nowPlaying}>
                {isPlaylist && <Text style={styles.seriesName} numberOfLines={2}>{series.title}</Text>}
                {isPlaylist && <Text style={styles.episode}>{t('talks.episode', { n: index + 1, total: series.items.length })}</Text>}
                <Text style={styles.videoTitle}>{current.title}</Text>
                <View style={styles.actions}>
                    <TouchableOpacity
                        ref={guideTarget('talk-series-watched')}
                        style={[styles.chip, watched && styles.chipOn]}
                        onPress={() => setWatched(current.videoId, !watched)}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: watched }}
                    >
                        <Check size={16} color={watched ? theme.featured : theme.featuredText} />
                        <Text style={[styles.chipText, watched && styles.chipTextOn]}>{t(watched ? 'talks.watched' : 'talks.markWatched')}</Text>
                    </TouchableOpacity>
                    {isPlaylist && index < series.items.length - 1 && (
                        <TouchableOpacity style={styles.chip} onPress={() => play(series.items[index + 1].videoId)} accessibilityRole="button">
                            <SkipForward size={16} color={theme.featuredText} />
                            <Text style={styles.chipText}>{t('talks.next')}</Text>
                        </TouchableOpacity>
                    )}
                </View>
            </View>
        </View>
    );

    // Notes as a notebook page: the moment in the margin, the note on the line, the next line ready at the video's current moment
    const notebook = (
        <>
            <Text style={common.groupLabel}>{t('talks.notes')}</Text>
            <View style={styles.notebook}>
                {notes.map(note => (
                    <View key={note.id} style={styles.line}>
                        <TouchableOpacity
                            style={styles.margin}
                            onPress={() => player.current?.seekTo(note.at)}
                            accessibilityRole="button"
                            accessibilityLabel={t('talks.seekA11y', { time: formatClock(note.at) })}
                        >
                            <Text style={[styles.stampText, note.id === activeNoteId && styles.stampActive]}>{formatClock(note.at)}</Text>
                        </TouchableOpacity>
                        <View style={[styles.lineBody, note.id === activeNoteId && styles.lineBodyActive]}>
                            <Text style={styles.noteText}>{note.text}</Text>
                            <TouchableOpacity onPress={() => deleteNote(note.id)} accessibilityLabel={t('talks.deleteNote')} hitSlop={8} style={styles.noteDelete}>
                                <X size={16} color={theme.textSecondary} />
                            </TouchableOpacity>
                        </View>
                    </View>
                ))}
                <View ref={guideTarget('talk-series-note')} collapsable={false} style={styles.line}>
                    <View style={styles.margin}>
                        <Text style={[styles.stampText, styles.stampNow]} accessibilityLabel={t('talks.noteAtA11y', { time: formatClock(noteTime) })}>
                            {formatClock(noteTime)}
                        </Text>
                    </View>
                    <View style={[styles.lineBody, styles.composer]}>
                        <TextInput
                            style={styles.noteInput}
                            value={noteText}
                            onChangeText={setNoteText}
                            placeholder={t('talks.notePlaceholder')}
                            placeholderTextColor={theme.textSecondary}
                            multiline
                        />
                        <TouchableOpacity
                            style={[styles.noteAdd, !noteText.trim() && common.disabled]}
                            onPress={addNote}
                            disabled={!noteText.trim()}
                            accessibilityRole="button"
                            accessibilityLabel={t('talks.addNote')}
                        >
                            <Plus size={20} color={theme.featuredText} />
                        </TouchableOpacity>
                    </View>
                </View>
                {/* The page goes on a little past the writing line, so its ruled line and the margin rule show */}
                <View style={[styles.line, styles.pageFoot]}>
                    <View style={styles.margin} />
                    <View style={[styles.lineBody, styles.pageFootBody]} />
                </View>
            </View>
        </>
    );

    // The series' videos
    const episodes = isPlaylist && (
        <>
            <View style={common.groupHeader}>
                <Text style={common.groupHeaderLabel}>{t('talks.episodes')}</Text>
                <TouchableOpacity onPress={refresh} disabled={refreshing} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('talks.refresh')}>
                    {refreshing ? <ActivityIndicator size="small" color={theme.primary} /> : <RefreshCw size={16} color={theme.primary} />}
                </TouchableOpacity>
            </View>
            {!series.complete && <Text style={styles.partial}>{t('talks.partial')}</Text>}
            <View style={common.groupCard}>
                {renderProgress()}
                {series.items.map((item, i) => {
                    const done = !!state.watched[item.videoId];
                    const playing = item.videoId === current.videoId;
                    return (
                        <TouchableOpacity
                            key={item.videoId}
                            ref={i === 0 ? guideTarget('talk-series-episode') : undefined}
                            style={[styles.item, i < series.items.length - 1 && styles.itemDivider, playing && styles.itemPlaying]}
                            onPress={() => play(item.videoId)}
                            accessibilityRole="button"
                            accessibilityState={{ selected: playing }}
                        >
                            <Text style={[styles.itemNumber, playing && styles.itemNumberPlaying]}>{i + 1}</Text>
                            <View style={common.thumbFrame}>
                                <Image source={{ uri: item.thumbnail }} style={[styles.itemThumb, done && styles.itemThumbDone]} />
                                {leftShare(item.videoId, item.seconds) > 0 && (
                                    <View style={common.thumbStrip}>
                                        <View style={[common.thumbStripFill, { width: `${leftShare(item.videoId, item.seconds) * 100}%` }]} />
                                    </View>
                                )}
                            </View>
                            <View style={common.flex1}>
                                <Text style={[common.text, done && styles.itemTitleDone]} numberOfLines={2}>{item.title}</Text>
                                {/* Boolean, not the position itself: a saved 0 would render as a bare text node and crash on native */}
                                {(item.seconds > 0 || !!state.positions[item.videoId]) && (
                                    <Text style={styles.itemMeta}>
                                        {state.positions[item.videoId] && !done
                                            ? t('talks.leftAt', { time: formatClock(state.positions[item.videoId]) })
                                            : formatClock(item.seconds)}
                                    </Text>
                                )}
                            </View>
                            <TouchableOpacity
                                onPress={() => setWatched(item.videoId, !done)}
                                style={[styles.check, done && styles.checkOn]}
                                accessibilityRole="checkbox"
                                accessibilityState={{ checked: done }}
                                accessibilityLabel={`${item.title}: ${t('talks.markWatched')}`}
                                hitSlop={8}
                            >
                                {done && <Check size={14} color={theme.featuredText} />}
                            </TouchableOpacity>
                        </TouchableOpacity>
                    );
                })}
            </View>
        </>
    );

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            {header}
            <ScrollView keepPlace="visit" contentContainerStyle={[styles.content, wide && styles.contentWide]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
                {wide ? (
                    // Wide screens: the notes beside the player, the episodes under it
                    <View style={styles.columns}>
                        <View style={styles.mainColumn}>
                            {cover}
                            {episodes}
                        </View>
                        <View style={styles.sideColumn}>{notebook}</View>
                    </View>
                ) : (
                    <>
                        {cover}
                        {notebook}
                        {episodes}
                    </>
                )}
            </ScrollView>
        </SafeAreaView>
    );
};
