import React from 'react';
import { ActivityIndicator, BackHandler, FlatList, ScrollView, StyleSheet, Text, useTVEventHandler, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react-native';
import { getArabicFontFamily } from '../../../src/constants/fonts';
import { getReciterListName } from '../../../src/constants/reciters';
import { loadSurah } from '../../../src/data/quranData';
import type { Surah } from '../../../src/types';
import { colors, fontSize, s } from '../theme';
import Focusable from '../components/Focusable';
import ArabicText from '../components/ArabicText';
import PickerOverlay from '../components/PickerOverlay';
import { useReaderFont, TRANSLATION_RATIO } from '../hooks/useReaderFont';
import { useReciter } from '../hooks/useReciter';
import { saveLastRead } from '../hooks/useLastRead';
import { useSurahPlayback } from '../hooks/useSurahPlayback';

interface Props {
  surahNumber: number;
  /** Verse to open at (resuming); the first verse when omitted */
  initialVerse?: number;
  onBack: () => void;
}

/**
 * Player-style reader: the whole screen is one verse. Left/right on the remote goes to the previous/next verse,
 * select plays or pauses, down reaches the control bar, back returns to the surah list. While a surah plays the
 * screen follows the recited verse.
 */
export default function SurahReaderScreen({ surahNumber, initialVerse = 1, onBack }: Props) {
  const { t } = useTranslation();
  const [surah, setSurah] = React.useState<Surah | null>(null);
  const [shown, setShown] = React.useState(initialVerse);
  const [stageFocused, setStageFocused] = React.useState(true);
  // Measured shrink so the verse and its meal always fit the stage (1 = no shrink)
  const [fit, setFit] = React.useState(1);
  const stageHeight = React.useRef(0);
  const { reciter, reciters, select: selectReciter } = useReciter();
  const readerFont = useReaderFont();
  const [picker, setPicker] = React.useState<'verse' | 'reciter' | 'font' | null>(null);
  const playback = useSurahPlayback(surahNumber, surah?.verseCount ?? 0, reciter.folder);
  const { current, playing, loading, togglePlayPause, toggleFrom } = playback;
  const verseCount = surah?.verseCount ?? 0;

  React.useEffect(() => {
    let cancelled = false;
    void loadSurah(surahNumber).then(loaded => { if (!cancelled) setSurah(loaded); });
    return () => { cancelled = true; };
  }, [surahNumber]);

  React.useEffect(() => { setFit(1); }, [shown, readerFont.size, readerFont.font.id]);

  // Remember where the reading stopped
  React.useEffect(() => {
    if (surah) saveLastRead({ surah: surahNumber, verse: shown }).catch(() => { });
  }, [surah, surahNumber, shown]);

  // The screen follows the verse being recited
  React.useEffect(() => {
    if (current !== null) setShown(current);
  }, [current]);

  React.useEffect(() => {
    if (picker) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onBack(); return true; });
    return () => sub.remove();
  }, [onBack, picker]);

  /** Moves to another verse; while a recitation is running it carries on from there */
  const goTo = React.useCallback((verse: number) => {
    if (verse < 1 || verse > verseCount) return;
    setShown(verse);
    if (current !== null) toggleFrom(verse);
  }, [verseCount, current, toggleFrom]);

  useTVEventHandler(event => {
    if (picker) return;
    if (event.eventType === 'playPause') togglePlayPause(shown);
    else if (stageFocused && event.eventType === 'right') goTo(shown + 1);
    else if (stageFocused && event.eventType === 'left') goTo(shown - 1);
  });

  if (!surah) {
    return <View style={styles.center}><ActivityIndicator size="large" color={colors.accent} /></View>;
  }
  const verse = surah.verses[shown - 1];
  const isCurrent = current === shown;
  // Long verses start smaller; whatever still overflows the stage is shrunk to fit after measuring (see onContentSizeChange)
  const size = readerFont.size * Math.max(0.45, Math.min(1, Math.sqrt(160 / verse.arabicText.length))) * fit;
  const jumpTo = (target: number) => { setPicker(null); goTo(target); };

  return (
    <View style={styles.root}>
      <View style={styles.top}>
        <Text style={styles.surahName}>{surah.name}</Text>
        <Text style={styles.arabicName}>{surah.arabicName}</Text>
        <Text style={styles.counter}>{shown} / {verseCount}</Text>
      </View>

      <Focusable
        style={styles.stage}
        focusedStyle={styles.stageFocused}
        hasTVPreferredFocus
        onFocus={() => setStageFocused(true)}
        onBlur={() => setStageFocused(false)}
        onPress={() => toggleFrom(shown)}>
        {() => (
          <ScrollView
            style={styles.stageScroll}
            contentContainerStyle={styles.stageContent}
            showsVerticalScrollIndicator={false}
            onLayout={e => { stageHeight.current = e.nativeEvent.layout.height; }}
            onContentSizeChange={(_w, h) => {
              const room = stageHeight.current;
              if (room > 0 && h > room + 1) setFit(f => Math.max(0.2, f * (room / h) * 0.96));
            }}>
            <ArabicText
              verse={verse}
              reciterId={reciter.id}
              active={isCurrent}
              positionRef={playback.positionRef}
              font={readerFont.font}
              size={size} />
            <Text style={[styles.translation, {
              fontSize: s(size * TRANSLATION_RATIO),
              lineHeight: s(size * TRANSLATION_RATIO * 1.45),
            }]}>{verse.translation}</Text>
          </ScrollView>
        )}
      </Focusable>

      <View style={styles.bar}>
        <Focusable style={styles.icon} accessibilityLabel="previous" onPress={() => goTo(shown - 1)}>
          <SkipBack size={s(40)} color={colors.text} />
        </Focusable>
        <Focusable style={styles.icon} accessibilityLabel="play" onPress={() => toggleFrom(shown)}>
          {isCurrent && loading
            ? <ActivityIndicator color={colors.accent} />
            : isCurrent && playing
              ? <Pause size={s(40)} color={colors.accent} />
              : <Play size={s(40)} color={colors.text} />}
        </Focusable>
        <Focusable style={styles.icon} accessibilityLabel="next" onPress={() => goTo(shown + 1)}>
          <SkipForward size={s(40)} color={colors.text} />
        </Focusable>
        <Focusable style={styles.action} onPress={() => setPicker('verse')}>
          <Text style={styles.actionText}>{t('goToVerse.title')}</Text>
        </Focusable>
        <Focusable style={styles.action} onPress={() => setPicker('reciter')}>
          <Text style={styles.actionText}>{getReciterListName(reciter)}</Text>
        </Focusable>
        <Focusable style={styles.action} onPress={() => setPicker('font')}>
          <Text style={styles.actionText}>{t('settingsScreen.sections.fontsTitle')}</Text>
        </Focusable>
        <Focusable
          style={styles.action}
          accessibilityLabel={t('surahDetailScreen.decreaseFontSize')}
          onPress={() => readerFont.changeSize(-1)}>
          <Text style={styles.actionText}><Text style={styles.smallA}>A</Text><Text style={styles.sign}>−</Text></Text>
        </Focusable>
        <Focusable
          style={styles.action}
          accessibilityLabel={t('surahDetailScreen.increaseFontSize')}
          onPress={() => readerFont.changeSize(1)}>
          <Text style={styles.actionText}><Text style={styles.bigA}>A</Text><Text style={styles.sign}>+</Text></Text>
        </Focusable>
      </View>

    {picker === 'verse' && (
      <PickerOverlay title={t('goToVerse.title')} onClose={() => setPicker(null)}>
        <FlatList
          data={surah.verses}
          keyExtractor={v => v.id}
          numColumns={8}
          contentContainerStyle={styles.listEnd}
          columnWrapperStyle={styles.chipRow}
          renderItem={({ item }) => (
            <Focusable
              style={styles.chip}
              focusedStyle={styles.noZoom}
              hasTVPreferredFocus={item.number === shown}
              onPress={() => jumpTo(item.number)}>
              <Text style={styles.chipText}>{item.number}</Text>
            </Focusable>
          )}
        />
      </PickerOverlay>
    )}
    {picker === 'font' && (
      <PickerOverlay title={t('settingsScreen.sections.fontsTitle')} onClose={() => setPicker(null)}>
        <View style={styles.sizeRow}>
          <Focusable
            style={styles.sizeButton}
            accessibilityLabel={t('surahDetailScreen.decreaseFontSize')}
            onPress={() => readerFont.changeSize(-1)}>
            <Text style={styles.sizeButtonText}>−</Text>
          </Focusable>
          <Text style={styles.sizeValue}>{readerFont.size}</Text>
          <Focusable
            style={styles.sizeButton}
            accessibilityLabel={t('surahDetailScreen.increaseFontSize')}
            onPress={() => readerFont.changeSize(1)}>
            <Text style={styles.sizeButtonText}>+</Text>
          </Focusable>
        </View>
        <FlatList
          data={readerFont.fonts}
          contentContainerStyle={styles.listEnd}
          keyExtractor={f => f.id}
          renderItem={({ item }) => (
            <Focusable
              style={styles.reciterRow}
              focusedStyle={styles.noZoom}
              hasTVPreferredFocus={item.id === readerFont.font.id}
              onPress={() => readerFont.selectFont(item.id)}>
              <View style={styles.fontRow}>
                <Text style={[styles.reciterText, item.id === readerFont.font.id && styles.reciterActive]}>{item.label}</Text>
                <Text style={[styles.fontSample, { fontFamily: getArabicFontFamily(item) }]}>{item.labelAr}</Text>
              </View>
            </Focusable>
          )}
        />
      </PickerOverlay>
    )}
    {picker === 'reciter' && (
      <PickerOverlay title={t('reciterSelector.title')} onClose={() => setPicker(null)}>
        <FlatList
          data={reciters}
          contentContainerStyle={styles.listEnd}
          keyExtractor={r => r.id}
          renderItem={({ item: r }) => (
            <Focusable
              style={styles.reciterRow}
              focusedStyle={styles.noZoom}
              hasTVPreferredFocus={r.id === reciter.id}
              onPress={() => { selectReciter(r.id); setPicker(null); }}>
              <Text style={[styles.reciterText, r.id === reciter.id && styles.reciterActive]}>{getReciterListName(r)}</Text>
            </Focusable>
          )}
        />
      </PickerOverlay>
    )}
    </View>
  );
}

const styles = StyleSheet.create({
  smallA: { fontSize: s(24) },
  bigA: { fontSize: s(36) },
  sign: { fontSize: s(24) },
  listEnd: { paddingBottom: s(96) },
  noZoom: { transform: [{ scale: 1 }] },
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  top: { flexDirection: 'row', alignItems: 'baseline', gap: s(24), paddingHorizontal: s(64), paddingTop: s(32) },
  surahName: { color: colors.text, fontSize: fontSize.menu },
  arabicName: { color: colors.accent, fontSize: fontSize.menu },
  counter: { color: colors.textMuted, fontSize: fontSize.body, marginLeft: 'auto' },
  stage: { flex: 1, marginHorizontal: s(48), marginVertical: s(16), backgroundColor: colors.surface },
  stageFocused: { transform: [{ scale: 1 }] },
  stageScroll: { flex: 1 },
  stageContent: { flexGrow: 1, justifyContent: 'center', alignItems: 'stretch', padding: s(40), gap: s(32) },
  translation: { color: colors.textMuted, textAlign: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: s(20), paddingBottom: s(28) },
  icon: { backgroundColor: colors.surface, width: s(96), height: s(72), alignItems: 'center', justifyContent: 'center' },
  action: { backgroundColor: colors.surface, height: s(72), paddingHorizontal: s(32), alignItems: 'center', justifyContent: 'center' },
  actionText: { color: colors.text, fontSize: fontSize.caption + s(4) },
  sizeRow: { flexDirection: 'row', alignItems: 'center', gap: s(32), marginBottom: s(24) },
  sizeButton: { backgroundColor: colors.surface, width: s(120), alignItems: 'center', paddingVertical: s(12) },
  sizeButtonText: { color: colors.text, fontSize: fontSize.title },
  sizeValue: { color: colors.text, fontSize: fontSize.title, minWidth: s(120), textAlign: 'center' },
  fontRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  fontSample: { color: colors.text, fontSize: s(48) },
  chipRow: { gap: s(16), marginBottom: s(16) },
  chip: { flex: 1, backgroundColor: colors.surface, alignItems: 'center', paddingVertical: s(20) },
  chipText: { color: colors.text, fontSize: fontSize.menu },
  reciterRow: { backgroundColor: colors.surface, padding: s(28), marginBottom: s(16) },
  reciterText: { color: colors.text, fontSize: fontSize.menu },
  reciterActive: { color: colors.accent },
});
