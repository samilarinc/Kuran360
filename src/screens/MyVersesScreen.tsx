import React, { useEffect, useMemo, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { BookMarked, ChevronDown, ChevronRight, ListPlus, Play, Plus, Square, Trash2 } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { AppHeader } from '@/components/AppHeader';
import { DownloadRequired } from '@/components/DownloadRequired';
import { MyVersesPresetSheet } from '@/components/MyVersesPresetSheet';
import { RowIconButton } from '@/components/RowIconButton';
import { FlatList } from '@/components/Scrollable';
import { SearchFilterPill } from '@/components/SearchFilterPill';
import { MemorizationSelection, SurahVersePickerModal } from '@/components/SurahVersePickerModal';
import { UndoSnackbar } from '@/components/UndoSnackbar';
import { Verse } from '@/components/Verse';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { getPresetName, getRangeLabel } from '@/data/myVersesPresets';
import { loadSurah } from '@/data/quranData';
import { useDownloadData } from '@/hooks/useDownloadData';
import { addMyVerses, removeMyVerses, useMyVerses } from '@/services/myVerses';
import { MyVersesEntry, myVersesId } from '@/services/myVersesMerge';
import { Verse as VerseType } from '@/types';
import { getSurahNameByNumber } from '@/utils/surahName';
import { createStyles } from './MyVersesScreen.styles';

interface MyVersesScreenProps {
    navigation: any;
    isDataAvailable: boolean;
}

type Row =
    | { kind: 'passage'; key: string; entry: MyVersesEntry; open: boolean }
    | { kind: 'verse'; key: string; verse: VerseType };

/** Longer passages (a whole Yâsîn) start closed, so the ones after them stay within reach */
const MAX_OPEN_VERSES = 10;

const FIRST_SELECTION: MemorizationSelection = { surahNumber: 1, scope: 'single', fromVerse: 1, toVerse: 1 };

/** The user's own list of passages being memorized or read regularly (after each prayer), open for reading in one page. */
export const MyVersesScreen: React.FC<MyVersesScreenProps> = ({ navigation, isDataAvailable }) => {
    const { theme, common } = useTheme();
    const { t } = useTranslation();
    const styles = useThemedStyles(createStyles);
    const download = useDownloadData({ isDataAvailable });
    const { audioState, toggleVerse, togglePlayPause, startRepeat, stop, repeatSession } = useGlobalAudio();
    const { settings, updateSettings } = useSettings();
    const showTransliteration = settings.myVersesTransliteration ?? settings.showTransliteration;
    const showTranslation = settings.myVersesTranslation ?? true;
    const entries = useMyVerses();

    const [surahs, setSurahs] = useState<Record<number, VerseType[]>>({});
    // Passages opened or closed by hand; the others follow their length
    const [toggled, setToggled] = useState<Record<string, boolean>>({});
    const [presetsOpen, setPresetsOpen] = useState(false);
    const [pickerOpen, setPickerOpen] = useState(false);
    // The last removed passage, offered back for a few seconds
    const [removed, setRemoved] = useState<{ entry: MyVersesEntry; at: number } | null>(null);

    const surahKey = [...new Set(entries.map(e => e.surah))].sort((a, b) => a - b).join(',');
    useEffect(() => {
        if (!isDataAvailable || !surahKey) return;
        let cancelled = false;
        for (const number of surahKey.split(',').map(Number)) {
            loadSurah(number)
                .then(surah => {
                    if (!cancelled && surah) setSurahs(current => ({ ...current, [number]: surah.verses }));
                })
                .catch(error => console.error('Error loading surah for my verses:', number, error));
        }
        return () => { cancelled = true; };
    }, [isDataAvailable, surahKey]);

    const rows = useMemo<Row[]>(() => entries.flatMap(entry => {
        const id = myVersesId(entry);
        const open = toggled[id] ?? entry.to - entry.from < MAX_OPEN_VERSES;
        const verses = open ? (surahs[entry.surah] ?? []).filter(v => v.number >= entry.from && v.number <= entry.to) : [];
        return [
            { kind: 'passage' as const, key: id, entry, open },
            // Passages may overlap, so a verse's key carries its passage
            ...verses.map(verse => ({ kind: 'verse' as const, key: `${id}-${verse.number}`, verse })),
        ];
    }), [entries, toggled, surahs]);

    const isPassageSession = (entry: MyVersesEntry) =>
        repeatSession?.surah === entry.surah && repeatSession.plan.start === entry.from && repeatSession.plan.end === entry.to;

    const isPassagePlaying = (entry: MyVersesEntry) => (audioState.isPlaying || audioState.isLoading) && isPassageSession(entry);

    /** Plays the passage once through, stops it, or goes on from where it was paused */
    const togglePassage = (entry: MyVersesEntry) => {
        if (isPassagePlaying(entry)) {
            stop();
        } else if (isPassageSession(entry)) {
            togglePlayPause();
        } else {
            startRepeat(entry.surah, { start: entry.from, end: entry.to, perVerse: 1, rangeCycles: 1, gapMs: 0 });
        }
    };

    const handleRemove = (entry: MyVersesEntry) => {
        removeMyVerses(entry);
        setRemoved({ entry, at: Date.now() });
    };

    const handleUndo = () => {
        if (removed) addMyVerses(removed.entry, removed.entry.addedAt);
        setRemoved(null);
    };

    const renderPassage = (entry: MyVersesEntry, open: boolean) => {
        const name = getPresetName(t, entry);
        const range = getRangeLabel(t, entry);
        const playing = isPassagePlaying(entry);
        const Chevron = open ? ChevronDown : ChevronRight;
        return (
            <View style={styles.passage}>
                <TouchableOpacity
                    style={styles.passageMain}
                    onPress={() => setToggled(current => ({ ...current, [myVersesId(entry)]: !open }))}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: open }}
                >
                    <Chevron size={18} color={theme.textSecondary} />
                    <View style={common.flex1}>
                        <Text style={styles.passageTitle}>{name ?? range}</Text>
                        {!!name && <Text style={common.smallText}>{range}</Text>}
                    </View>
                </TouchableOpacity>
                <RowIconButton
                    icon={playing ? Square : Play}
                    filled
                    onPress={() => togglePassage(entry)}
                    accessibilityLabel={t(playing ? 'myVerses.stop' : 'myVerses.listen', { name: name ?? range })}
                />
                <RowIconButton
                    icon={Trash2}
                    onPress={() => handleRemove(entry)}
                    accessibilityLabel={t('myVerses.remove', { name: name ?? range })}
                    color={theme.error}
                />
            </View>
        );
    };

    const addButtons = (
        <View style={styles.addButtons}>
            <AppButton
                title={t('myVerses.addPreset')}
                icon={<ListPlus size={18} color={theme.headerText} />}
                onPress={() => setPresetsOpen(true)}
            />
            <AppButton
                title={t('myVerses.addFromSurah')}
                variant="outline"
                icon={<Plus size={18} color={theme.primary} />}
                onPress={() => setPickerOpen(true)}
            />
        </View>
    );

    // Someone reading from memory may want only the Arabic; the other screens keep their own settings
    const displayOptions = (
        <View style={styles.displayOptions}>
            <Text style={common.smallText}>{t('myVerses.show')}</Text>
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
        </View>
    );

    const renderContent = () => {
        if (!isDataAvailable) {
            return (
                <DownloadRequired
                    title={t('homeScreen.downloadTitle')}
                    description={t('homeScreen.downloadDescription')}
                    totalBytes={download.totalBytes}
                    downloading={download.downloading}
                    downloadProgress={download.downloadProgress}
                    downloadStatus={download.downloadStatus}
                    downloadedBytes={download.downloadedBytes}
                    onDownloadPress={download.handleDownloadData}
                />
            );
        }
        if (entries.length === 0) {
            return (
                <View style={common.emptyState}>
                    <View style={styles.emptyIcon}>
                        <BookMarked size={26} color={theme.accent} />
                    </View>
                    <Text style={styles.emptyTitle}>{t('myVerses.emptyTitle')}</Text>
                    <Text style={styles.emptyText}>{t('myVerses.emptyText')}</Text>
                    {addButtons}
                </View>
            );
        }
        return (
            <FlatList
                data={rows}
                keyExtractor={row => row.key}
                contentContainerStyle={styles.list}
                initialNumToRender={8}
                windowSize={7}
                ListHeaderComponent={displayOptions}
                ListFooterComponent={addButtons}
                renderItem={({ item }) => (item.kind === 'passage' ? renderPassage(item.entry, item.open) : (
                    <Verse
                        verse={item.verse}
                        isPlaying={audioState.isPlaying && audioState.currentVerse?.id === item.verse.id}
                        onPlayPress={toggleVerse}
                        showBookmarkButton
                        navigation={navigation}
                        showTransliteration={showTransliteration}
                        showTranslations={showTranslation}
                        label={t('quranDuas.verseLabel', { surah: getSurahNameByNumber(t, item.verse.surahNumber), verse: item.verse.number })}
                    />
                ))}
            />
        );
    };

    return (
        <SafeAreaView edges={['left', 'right']} style={common.container}>
            <AppHeader
                showReciter
                title={t('myVerses.title')}
                showBackButton
                onBackPress={() => navigation.goBack()}
                showHomeButton
                onHomePress={() => navigation.navigate('Main')}
            />

            {renderContent()}

            <MyVersesPresetSheet visible={presetsOpen} onClose={() => setPresetsOpen(false)} />
            <SurahVersePickerModal
                visible={pickerOpen}
                selection={FIRST_SELECTION}
                onSelect={({ surahNumber, fromVerse, toVerse }) => addMyVerses({ surah: surahNumber, from: fromVerse, to: toVerse })}
                onClose={() => setPickerOpen(false)}
                title={t('myVerses.addFromSurah')}
                confirmTitle={t('myVerses.add')}
                confirmIcon={<Plus size={16} color={theme.headerText} />}
            />

            {removed && (
                <UndoSnackbar
                    key={removed.at}
                    message={t('bookmarks.removed')}
                    actionLabel={t('bookmarks.undo')}
                    onAction={handleUndo}
                    onTimeout={() => setRemoved(null)}
                />
            )}
        </SafeAreaView>
    );
};
