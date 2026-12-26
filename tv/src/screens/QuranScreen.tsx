import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { hasAnyData, loadAllVerses } from '../../../src/data/quranData';
import { ensureQuranDb } from '../ensureQuranDb';
import { colors, fontSize, s } from '../theme';
import { LastRead, loadLastRead } from '../hooks/useLastRead';
import SurahListScreen from './SurahListScreen';
import SurahReaderScreen from './SurahReaderScreen';

/** Quran section: makes sure the verse data is on the device, then shows the surah list or a surah */
export default function QuranScreen({ onImmersive, openAt }: { onImmersive: (immersive: boolean) => void; openAt?: { number: number; verse: number } | null }) {
  const { t } = useTranslation();
  const [ready, setReady] = React.useState(false);
  const [status, setStatus] = React.useState(t('homeScreen.loading'));
  const [surah, setSurah] = React.useState<{ number: number; verse?: number } | null>(openAt ?? null);
  const [lastRead, setLastRead] = React.useState<LastRead | null>(null);

  // Read again whenever the list is showing, so it reflects the reading that just ended
  React.useEffect(() => {
    if (surah === null) void loadLastRead().then(setLastRead);
  }, [surah]);

  // The reader takes the whole screen
  React.useEffect(() => {
    onImmersive(surah !== null);
    return () => onImmersive(false);
  }, [surah, onImmersive]);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      await ensureQuranDb();
      // The bundled database normally has everything; this only downloads if it is somehow empty
      if (!(await hasAnyData())) {
        await loadAllVerses((_progress, text) => { if (!cancelled) setStatus(text); });
      }
      if (!cancelled) setReady(true);
    })().catch(() => { if (!cancelled) setStatus(t('download.failed')); });
    return () => { cancelled = true; };
  }, [t]);

  if (!ready) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={styles.status}>{status}</Text>
      </View>
    );
  }
  return surah === null
    ? <SurahListScreen lastRead={lastRead} onSelect={(number, verse) => setSurah({ number, verse })} />
    : <SurahReaderScreen surahNumber={surah.number} initialVerse={surah.verse} onBack={() => setSurah(null)} />;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: s(24) },
  status: { color: colors.textMuted, fontSize: fontSize.body },
});
