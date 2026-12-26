import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getRandomVerse } from '../../../src/data/quranData';
import type { Surah, Verse } from '../../../src/types';
import { colors, fontSize, s } from '../theme';
import Focusable from '../components/Focusable';
import ArabicText from '../components/ArabicText';
import { useReaderFont } from '../hooks/useReaderFont';

/** Longest verse (in letters) the card shows; longer ones are skipped so the text never needs scrolling */
const MAX_LENGTH = 320;
const NO_POSITION = { current: null };

/** A random verse with its meal, and two buttons: open it in the reader, or draw another */
export default function RandomVerseScreen({ onGoTo }: { onGoTo: (surah: number, verse: number) => void }) {
  const { t } = useTranslation();
  const { font, size } = useReaderFont();
  const [picked, setPicked] = React.useState<{ surah: Surah; verse: Verse } | null>(null);

  const draw = React.useCallback(async () => {
    for (let attempt = 0; attempt < 12; attempt++) {
      const result = await getRandomVerse();
      if (result && result.verse.arabicText.length <= MAX_LENGTH) {
        setPicked({ surah: result.surah, verse: result.verse });
        return;
      }
    }
  }, []);
  React.useEffect(() => { draw().catch(() => { }); }, [draw]);

  if (!picked) return <View style={styles.center}><ActivityIndicator size="large" color={colors.accent} /></View>;

  const { surah, verse } = picked;
  // Longer verses get smaller letters so the card always fits
  const scale = Math.max(0.4, Math.min(1, Math.sqrt(140 / verse.arabicText.length)));
  return (
    <View style={styles.root}>
      <Text style={styles.reference}>{surah.name}, {verse.number}</Text>
      <View style={styles.card}>
        <ArabicText verse={verse} reciterId="" active={false} positionRef={NO_POSITION} font={font} size={size * scale * 0.85} />
        <Text style={[styles.meal, { fontSize: s(size * scale * 0.85 * 0.55) }]}>{verse.translation}</Text>
      </View>
      <View style={styles.buttons}>
        <Focusable style={styles.button} onPress={() => onGoTo(verse.surahNumber, verse.number)}>
          <Text style={styles.buttonText}>{t('goToVerse.title')}</Text>
        </Focusable>
        <Focusable style={styles.button} hasTVPreferredFocus onPress={draw}>
          <Text style={styles.buttonText}>{t('tv.newRandomVerse')}</Text>
        </Focusable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: s(56), gap: s(24) },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  reference: { color: colors.accent, fontSize: fontSize.menu, textAlign: 'center' },
  card: { flex: 1, backgroundColor: colors.surface, borderRadius: s(24), padding: s(40), justifyContent: 'center', alignItems: 'center', gap: s(24) },
  meal: { color: colors.textMuted, textAlign: 'center' },
  buttons: { flexDirection: 'row', justifyContent: 'center', gap: s(24) },
  button: { backgroundColor: colors.surface, height: s(72), paddingHorizontal: s(40), alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: colors.text, fontSize: fontSize.body },
});
