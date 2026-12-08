import React, { useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, TextInput, Image, Alert, Platform, ActivityIndicator, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Check, ExternalLink, RefreshCw, SkipForward, Trash2, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { AppHeader } from '@/components/AppHeader';
import { YouTubePlayer, type YouTubePlayerHandle } from '@/components/YouTubePlayer';
import { useTalks } from '@/hooks/useTalks';
import { TalkNote, fetchSeries, formatClock, nextVideo } from '@/services/talks';
import { createStyles } from './TalkSeriesScreen.styles';

interface TalkSeriesScreenProps {
    navigation: any;
    seriesId: string;
}

// Where a video was left is saved at most this often while it plays
const POSITION_EVERY_S = 10;

const confirm = (title: string, message: string, ok: string, cancel: string, onOk: () => void) => {
    if (Platform.OS === 'web') {
        if ((globalThis as any).confirm?.(`${title}\n\n${message}`)) onOk();
        return;
    }
    Alert.alert(title, message, [{ text: cancel, style: 'cancel' }, { text: ok, style: 'destructive', onPress: onOk }]);
};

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
    const [refreshing, setRefreshing] = useState(false);

    const series = state?.series.find(s => s.id === seriesId);

    // Open on the video last watched, else the first one not watched
    useEffect(() => {
        if (series && state && !videoId) setVideoId(series.lastVideoId ?? nextVideo(series, state).videoId);
    }, [series, state, videoId]);

    if (!state) return <View style={common.container} />;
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
        setVideoId(id);
        update(s => ({ ...s, series: s.series.map(x => (x.id === series.id ? { ...x, lastVideoId: id } : x)) }));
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

    const remove = () =>
        confirm(t('talks.removeTitle'), t('talks.removeMessage'), t('talks.remove'), t('talks.cancel'), () => {
            // Notes and watched marks stay: the same videos may come back in another series
            update(s => ({ ...s, series: s.series.filter(x => x.id !== series.id) }), true);
            navigation.navigate('Talks');
        });

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                // A long video or series name has no room in the header, on phones above all: it sits under the player
                title={t('talks.title')}
                showBackButton={true}
                onBackPress={() => navigation.goBack()}
                showHomeButton={true}
                onHomePress={() => navigation.navigate('Main')}
            />
            <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
                {current.embeddable === false || refused.has(current.videoId) ? (
                    // YouTube only plays it on its own site: open it there, from where it was left
                    <View style={[styles.player, styles.blocked]}>
                        {!!current.thumbnail && <Image source={{ uri: current.thumbnail }} style={styles.blockedImage} blurRadius={4} />}
                        <View style={styles.blockedShade} />
                        <Text style={styles.blockedText}>{t('talks.notEmbeddable')}</Text>
                        <TouchableOpacity
                            style={styles.blockedButton}
                            onPress={() => Linking.openURL(`https://www.youtube.com/watch?v=${current.videoId}&t=${Math.floor(state.positions[current.videoId] ?? 0)}s`)}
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
                    {isPlaylist && (
                        <Text style={styles.episode} numberOfLines={2}>
                            {series.title} · {t('talks.episode', { n: index + 1, total: series.items.length })}
                        </Text>
                    )}
                    <Text style={styles.videoTitle}>{current.title}</Text>
                    <View style={styles.actions}>
                        <TouchableOpacity
                            style={[styles.chip, watched && styles.chipOn]}
                            onPress={() => setWatched(current.videoId, !watched)}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: watched }}
                        >
                            <Check size={16} color={watched ? theme.featuredText : theme.text} />
                            <Text style={[styles.chipText, watched && styles.chipTextOn]}>{t(watched ? 'talks.watched' : 'talks.markWatched')}</Text>
                        </TouchableOpacity>
                        {isPlaylist && index < series.items.length - 1 && (
                            <TouchableOpacity style={styles.chip} onPress={() => play(series.items[index + 1].videoId)}>
                                <SkipForward size={16} color={theme.text} />
                                <Text style={styles.chipText}>{t('talks.next')}</Text>
                            </TouchableOpacity>
                        )}
                    </View>
                </View>

                {/* Notes, each at the moment it was written */}
                <Text style={common.groupLabel}>{t('talks.notes')}</Text>
                <View style={[common.groupCard, styles.notes]}>
                    <View style={styles.noteInputRow}>
                        <TextInput
                            style={[common.input, styles.noteInput]}
                            value={noteText}
                            onChangeText={setNoteText}
                            placeholder={t('talks.notePlaceholder')}
                            placeholderTextColor={theme.textSecondary}
                            multiline
                        />
                        <TouchableOpacity
                            style={[common.button, common.buttonPrimary, styles.noteAdd, !noteText.trim() && common.disabled]}
                            onPress={addNote}
                            disabled={!noteText.trim()}
                        >
                            <Text style={common.buttonTextPrimary}>{t('talks.addNote')}</Text>
                        </TouchableOpacity>
                    </View>
                    <Text style={styles.noteHint}>{t('talks.noteHint')}</Text>
                    {notes.map(note => (
                        <View key={note.id} style={styles.note}>
                            <TouchableOpacity
                                style={styles.stamp}
                                onPress={() => player.current?.seekTo(note.at)}
                                accessibilityRole="button"
                                accessibilityLabel={t('talks.seekA11y', { time: formatClock(note.at) })}
                            >
                                <Text style={styles.stampText}>{formatClock(note.at)}</Text>
                            </TouchableOpacity>
                            <Text style={[common.text, common.flex1]}>{note.text}</Text>
                            <TouchableOpacity onPress={() => deleteNote(note.id)} accessibilityLabel={t('talks.deleteNote')} hitSlop={8}>
                                <X size={16} color={theme.textSecondary} />
                            </TouchableOpacity>
                        </View>
                    ))}
                </View>

                {/* The series' videos */}
                {isPlaylist && (
                    <>
                        <View style={styles.listHeader}>
                            <Text style={[common.groupLabel, common.flex1]}>{t('talks.episodes')}</Text>
                            <TouchableOpacity onPress={refresh} disabled={refreshing} style={styles.refresh} accessibilityLabel={t('talks.refresh')}>
                                {refreshing ? <ActivityIndicator size="small" color={theme.primary} /> : <RefreshCw size={16} color={theme.primary} />}
                            </TouchableOpacity>
                        </View>
                        {!series.complete && <Text style={styles.partial}>{t('talks.partial')}</Text>}
                        <View style={common.groupCard}>
                            {series.items.map((item, i) => {
                                const done = !!state.watched[item.videoId];
                                const playing = item.videoId === current.videoId;
                                return (
                                    <TouchableOpacity
                                        key={item.videoId}
                                        style={[styles.item, i < series.items.length - 1 && styles.itemDivider, playing && styles.itemPlaying]}
                                        onPress={() => play(item.videoId)}
                                    >
                                        <Text style={[styles.itemNumber, playing && styles.itemNumberPlaying]}>{i + 1}</Text>
                                        <Image source={{ uri: item.thumbnail }} style={[styles.itemThumb, done && styles.itemThumbDone]} />
                                        <View style={common.flex1}>
                                            <Text style={[common.text, done && styles.itemTitleDone]} numberOfLines={2}>{item.title}</Text>
                                            {(item.seconds > 0 || state.positions[item.videoId]) && (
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
                                            accessibilityLabel={t('talks.markWatched')}
                                            hitSlop={8}
                                        >
                                            {done && <Check size={14} color={theme.featuredText} />}
                                        </TouchableOpacity>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    </>
                )}

                <TouchableOpacity style={styles.removeRow} onPress={remove}>
                    <Trash2 size={16} color={theme.error} />
                    <Text style={styles.removeText}>{t(isPlaylist ? 'talks.removeSeries' : 'talks.removeVideo')}</Text>
                </TouchableOpacity>
            </ScrollView>
        </SafeAreaView>
    );
};
