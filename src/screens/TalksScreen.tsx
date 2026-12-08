import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, TextInput, Image, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronRight, MonitorPlay } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { AppHeader } from '@/components/AppHeader';
import { ProgressBar } from '@/components/ProgressBar';
import { useTalks } from '@/hooks/useTalks';
import { fetchSeries, nextVideo, parseYouTubeLink, watchedCount } from '@/services/talks';
import { createStyles } from './TalksScreen.styles';

interface TalksScreenProps {
    navigation: any;
}

/** The talk series and videos the user added from YouTube, and the field to add one by its link */
export const TalksScreen: React.FC<TalksScreenProps> = ({ navigation }) => {
    const { t } = useTranslation();
    const { theme, common } = useTheme();
    const styles = useThemedStyles(createStyles);
    const { state, update } = useTalks();
    const [link, setLink] = useState('');
    const [adding, setAdding] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const open = (seriesId: string) => navigation.navigate('TalkSeries', { seriesId });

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
            open(series.id);
        } catch (e: any) {
            setError(t(e?.message === 'notFound' ? 'talks.errorNotFound' : 'talks.errorUnavailable'));
        } finally {
            setAdding(false);
        }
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
            <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
                <View style={styles.addRow}>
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
                        keyboardType="url"
                        returnKeyType="go"
                        onSubmitEditing={add}
                        accessibilityLabel={t('talks.linkLabel')}
                    />
                    <TouchableOpacity
                        style={[common.button, common.buttonPrimary, styles.addButton, (!link.trim() || adding) && common.disabled]}
                        onPress={add}
                        disabled={!link.trim() || adding}
                    >
                        {adding
                            ? <ActivityIndicator size="small" color={theme.headerText} />
                            : <Text style={common.buttonTextPrimary}>{t('talks.add')}</Text>}
                    </TouchableOpacity>
                </View>
                {error && <Text style={styles.error}>{error}</Text>}

                {!state ? (
                    <ActivityIndicator style={styles.loading} color={theme.primary} />
                ) : state.series.length === 0 ? (
                    <View style={styles.empty}>
                        <MonitorPlay size={40} color={theme.iconPrimary} />
                        <Text style={[common.textStrong, common.textCenter]}>{t('talks.emptyTitle')}</Text>
                        <Text style={[common.smallText, common.textCenter, styles.emptyText]}>{t('talks.emptyText')}</Text>
                    </View>
                ) : (
                    <View style={styles.list}>
                        {state.series.map(series => {
                            const next = nextVideo(series, state);
                            const done = watchedCount(series, state);
                            const total = series.items.length;
                            return (
                                <TouchableOpacity
                                    key={series.id}
                                    style={styles.card}
                                    onPress={() => open(series.id)}
                                    accessibilityRole="button"
                                >
                                    <Image source={{ uri: next.thumbnail }} style={styles.thumb} />
                                    <View style={styles.cardBody}>
                                        <Text style={common.textStrong} numberOfLines={2}>{series.title}</Text>
                                        {series.kind === 'playlist' ? (
                                            <>
                                                <Text style={styles.meta}>{t('talks.progress', { done, total })}</Text>
                                                <ProgressBar progress={total ? done / total : 0} height={4} style={styles.bar} />
                                            </>
                                        ) : (
                                            <Text style={styles.meta}>{t(done ? 'talks.watched' : 'talks.singleVideo')}</Text>
                                        )}
                                    </View>
                                    <ChevronRight size={18} color={theme.textSecondary} />
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                )}
            </ScrollView>
        </SafeAreaView>
    );
};
