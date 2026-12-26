import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Play, Square } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { MyVersesSheet } from '@/components/MyVersesSheet';
import { QuranDataRequired } from '@/components/QuranDataRequired';
import { FlatList } from '@/components/Scrollable';
import { SearchFilterPill } from '@/components/SearchFilterPill';
import { Verse } from '@/components/Verse';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { useSettings } from '@/contexts/SettingsContext';
import { CommonStyles, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { getPassageName, getRangeLabel } from '@/data/myVersesPresets';
import { loadSurah } from '@/data/quranData';
import { removeMyVerses, useMyVerses } from '@/services/myVerses';
import { myVersesId, VerseRange } from '@/services/myVersesMerge';
import { SPACING, Theme } from '@/theme';
import { Verse as VerseType } from '@/types';

interface MyVersesPassageScreenProps {
    navigation: any;
    range: VerseRange;
    isDataAvailable: boolean;
}

/** One passage of My Verses, open for reading and listening; the user's own can be renamed and removed here. */
export const MyVersesPassageScreen: React.FC<MyVersesPassageScreenProps> = ({ navigation, range, isDataAvailable }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const { audioState, toggleVerse, togglePlayPause, startRepeat, stop, repeatSession } = useGlobalAudio();
    const { settings, updateSettings } = useSettings();
    const showTransliteration = settings.myVersesTransliteration ?? settings.showTransliteration;
    const showTranslation = settings.myVersesTranslation ?? true;
    const { surah, from, to } = range;
    const entry = useMyVerses().find(e => myVersesId(e) === myVersesId(range));
    const [verses, setVerses] = useState<VerseType[]>([]);
    const [renaming, setRenaming] = useState(false);

    useEffect(() => {
        if (!isDataAvailable) return;
        let cancelled = false;
        loadSurah(surah)
            .then(loaded => {
                if (!cancelled && loaded) setVerses(loaded.verses.filter(v => v.number >= from && v.number <= to));
            })
            .catch(error => console.error('Error loading surah for my verses:', surah, error));
        return () => { cancelled = true; };
    }, [isDataAvailable, surah, from, to]);

    if (!isDataAvailable) return <QuranDataRequired navigation={navigation} />;

    const reference = getRangeLabel(t, range);
    const name = getPassageName(t, entry ?? range);
    const inSession = repeatSession?.surah === surah && repeatSession.plan.start === from && repeatSession.plan.end === to;
    const playing = inSession && (audioState.isPlaying || audioState.isLoading);

    const PlayIcon = playing ? Square : Play;

    /** Plays the passage once through, stops it, or goes on from where it was paused */
    const togglePassage = () => {
        if (playing) stop();
        else if (inSession) togglePlayPause();
        else startRepeat(surah, { start: from, end: to, perVerse: 1, rangeCycles: 1, gapMs: 0 });
    };

    const confirmRemove = () => Alert.alert(t('myVerses.removeTitle'), name ?? reference, [
        { text: t('noteSheet.cancel'), style: 'cancel' },
        {
            text: t('bookmarks.remove'),
            style: 'destructive',
            onPress: () => {
                removeMyVerses(range);
                navigation.goBack();
            },
        },
    ]);

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                showReciter
                title={name ?? reference}
                subtitle={name && reference}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />

            <FlatList
                data={verses}
                keyExtractor={verse => String(verse.id)}
                contentContainerStyle={styles.list}
                initialNumToRender={8}
                windowSize={7}
                ListHeaderComponent={
                    <View style={styles.toolbar}>
                        <SearchFilterPill
                            label={t('myVerses.transliteration')}
                            selected={showTransliteration}
                            onPress={() => updateSettings({ myVersesTransliteration: !showTransliteration })}
                        />
                        <SearchFilterPill
                            label={t('myVerses.translation')}
                            selected={showTranslation}
                            onPress={() => updateSettings({ myVersesTranslation: !showTranslation })}
                        />
                        <View style={common.flex1} />
                        {/* A single verse has its own play button on its card */}
                        {to > from && (
                            <AppButton
                                title={t(playing ? 'myVerses.stop' : 'myVerses.listenAll')}
                                icon={<PlayIcon size={13} color={theme.iconPrimary} fill={theme.iconPrimary} />}
                                variant="outline"
                                size="small"
                                shape="pill"
                                onPress={togglePassage}
                                style={{ borderColor: theme.iconPrimary }}
                                textStyle={{ color: theme.iconPrimary }}
                            />
                        )}
                    </View>
                }
                ListFooterComponent={entry ? (
                    <View style={styles.footer}>
                        <AppButton title={t(entry.name ? 'myVerses.rename' : 'myVerses.giveName')} variant="ghost" size="small" onPress={() => setRenaming(true)} />
                        <AppButton title={t('bookmarks.remove')} variant="ghost" size="small" onPress={confirmRemove} textStyle={{ color: theme.error }} />
                    </View>
                ) : null}
                renderItem={({ item }) => (
                    <Verse
                        verse={item}
                        isPlaying={audioState.isPlaying && audioState.currentVerse?.id === item.id}
                        onPlayPress={toggleVerse}
                        showBookmarkButton
                        navigation={navigation}
                        showTransliteration={showTransliteration}
                        showTranslations={showTranslation}
                    />
                )}
            />

            <MyVersesSheet visible={renaming} entry={entry} onClose={() => setRenaming(false)} />
        </SafeAreaView>
    );
};

const createStyles = (_theme: Theme, common: CommonStyles) => StyleSheet.create({
    // Vertical only: the verse cards bring their own side margin, like in the reader
    list: {
        paddingBottom: SPACING.xl * 2,
    },
    toolbar: {
        ...common.row,
        flexWrap: 'wrap',
        gap: SPACING.sm,
        marginVertical: SPACING.sm,
        marginHorizontal: SPACING.md,
    },
    footer: {
        flexDirection: 'row',
        justifyContent: 'center',
        gap: SPACING.md,
        marginTop: SPACING.md,
    },
});
