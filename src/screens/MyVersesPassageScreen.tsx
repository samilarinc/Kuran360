import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Play, Square } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { MyVersesSheet } from '@/components/MyVersesSheet';
import { PassageRepeat } from '@/components/PassageRepeat';
import { QuranDataRequired } from '@/components/QuranDataRequired';
import { FlatList } from '@/components/Scrollable';
import { Verse } from '@/components/Verse';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { useSettings } from '@/contexts/SettingsContext';
import { CommonStyles, useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { passageToolId } from '@/data/menuTools';
import { getPassageName, getRangeLabel } from '@/data/myVersesPresets';
import { loadSurah } from '@/data/quranData';
import { useShortcutPin } from '@/hooks/useShortcutTools';
import { removeMyVerses, useMyVerses } from '@/services/myVerses';
import { myVersesId, VerseRange } from '@/services/myVersesMerge';
import { FONT_SIZES, SPACING, Theme } from '@/theme';
import { Verse as VerseType } from '@/types';
import { guideTarget } from '@/services/guide';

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
    const showRepeat = settings.myVersesRepeat ?? false;
    const { surah, from, to } = range;
    const entry = useMyVerses().find(e => myVersesId(e) === myVersesId(range));
    const [verses, setVerses] = useState<VerseType[]>([]);
    const [renaming, setRenaming] = useState(false);
    const { isPinned, togglePin } = useShortcutPin();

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

    const toolId = passageToolId(range);
    const reference = getRangeLabel(t, range);
    const name = getPassageName(t, entry ?? range);
    const inSession = repeatSession?.surah === surah && repeatSession.plan.start >= from && repeatSession.plan.end <= to;
    const playing = inSession && (audioState.isPlaying || audioState.isLoading);

    const PlayIcon = playing ? Square : Play;

    /** Plays the passage once through, stops it, or goes on from where it was paused */
    const togglePassage = () => {
        if (playing) void stop();
        else if (inSession) void togglePlayPause();
        else void startRepeat(surah, { start: from, end: to, perVerse: 1, rangeCycles: 1, gapMs: 0 });
    };

    /** A plain word; the gilded rule under it says it is shown */
    const renderToggle = (label: string, shown: boolean, onPress: () => void) => (
        <TouchableOpacity style={styles.toggle} onPress={onPress} activeOpacity={0.6} accessibilityRole="switch" accessibilityState={{ checked: shown }}>
            <Text style={[styles.toggleText, shown && styles.toggleTextShown]}>{label}</Text>
            {shown && <View style={styles.toggleRule} />}
        </TouchableOpacity>
    );

    const confirmRemove = () => Alert.alert(t('myVerses.removeTitle'), name ?? reference, [
        { text: t('noteSheet.cancel'), style: 'cancel' },
        {
            text: t('bookmarks.remove'),
            style: 'destructive',
            onPress: () => {
                void removeMyVerses(range);
                navigation.goBack();
            },
        },
    ]);

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                showReciter
                title={name ?? reference}
                subtitle={name ? reference : undefined}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />

            <FlatList
                keepPlace="visit"
                data={verses}
                keyExtractor={verse => String(verse.id)}
                contentContainerStyle={styles.list}
                initialNumToRender={8}
                windowSize={7}
                ListHeaderComponent={
                    <>
                        <View ref={guideTarget('my-verses-passage-toolbar')} collapsable={false} style={styles.toolbar}>
                            {renderToggle(t('myVerses.transliteration'), showTransliteration, () => updateSettings({ myVersesTransliteration: !showTransliteration }))}
                            {renderToggle(t('myVerses.translation'), showTranslation, () => updateSettings({ myVersesTranslation: !showTranslation }))}
                            {renderToggle(t('myVerses.repeat.repeat'), showRepeat, () => updateSettings({ myVersesRepeat: !showRepeat }))}
                            <View style={common.flex1} />
                            {/* A single verse has its own play button on its card, the repeat panel its own start button */}
                            {to > from && !showRepeat && (
                                <TouchableOpacity ref={guideTarget('my-verses-passage-listen')} style={styles.listen} onPress={togglePassage} activeOpacity={0.6} accessibilityRole="button">
                                    <PlayIcon size={14} color={theme.iconPrimary} fill={theme.iconPrimary} />
                                    <Text style={styles.listenText}>{t(playing ? 'myVerses.stop' : 'myVerses.listenAll')}</Text>
                                </TouchableOpacity>
                            )}
                        </View>
                        {showRepeat && <PassageRepeat range={range} />}
                    </>
                }
                ListFooterComponent={
                    <View ref={guideTarget('my-verses-passage-footer')} collapsable={false} style={styles.footer}>
                        <AppButton title={t(isPinned(toolId) ? 'myVerses.unpin' : 'myVerses.pin')} variant="ghost" size="small" onPress={() => togglePin(toolId, name ?? reference)} />
                        {entry && (
                            <>
                                <AppButton title={t(entry.name ? 'myVerses.rename' : 'myVerses.giveName')} variant="ghost" size="small" onPress={() => setRenaming(true)} />
                                <AppButton title={t('bookmarks.remove')} variant="ghost" size="small" onPress={confirmRemove} textStyle={{ color: theme.error }} />
                            </>
                        )}
                    </View>
                }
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

const createStyles = (theme: Theme, common: CommonStyles) => StyleSheet.create({
    // Vertical only: the verse cards bring their own side margin, like in the reader
    list: {
        paddingBottom: SPACING.xl * 2,
    },
    toolbar: {
        ...common.row,
        gap: SPACING.md,
        marginTop: SPACING.xs,
        marginHorizontal: SPACING.md,
    },
    toggle: {
        minHeight: 44,
        justifyContent: 'center',
    },
    toggleText: {
        fontSize: FONT_SIZES.medium,
        color: theme.textSecondary,
    },
    toggleTextShown: {
        fontWeight: '600',
        color: theme.text,
    },
    toggleRule: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 8,
        height: 2,
        borderRadius: 1,
        backgroundColor: theme.accent,
    },
    listen: {
        ...common.row,
        gap: SPACING.sm,
        minHeight: 44,
    },
    listenText: {
        fontSize: FONT_SIZES.medium,
        fontWeight: '600',
        color: theme.iconPrimary,
    },
    footer: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: SPACING.md,
        marginTop: SPACING.md,
    },
});
