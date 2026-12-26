import React from 'react';
import { StyleSheet, Text } from 'react-native';
import type { Verse } from '../../../src/types';
import { getSpacedArabicText, getWordSegments } from '../../../src/utils/arabicText';
import { getActiveWordIndex, getVerseWordStarts } from '../../../src/services/wordTimings';
import { colors, s } from '../theme';
import type { ArabicFontOption } from '../../../src/constants/fonts';
import { getArabicFontFamily, withArabicMarkRoom } from '../../../src/constants/fonts';
import type { PlaybackPosition } from '../hooks/useSurahPlayback';

const TICK_MS = 80;

interface Props {
  verse: Verse;
  reciterId: string;
  /** True for the verse being recited: only that one follows the voice word by word */
  active: boolean;
  positionRef: React.MutableRefObject<PlaybackPosition | null>;
  font: ArabicFontOption;
  size: number;
}

/** The verse's Arabic text; while it is recited the current word is highlighted (reciters without word timings show plain text) */
export default function ArabicText({ verse, reciterId, active, positionRef, font, size }: Props) {
  // Android clips the first and last line to the line box; this gives tall marks room without moving the layout
  const textStyle = withArabicMarkRoom([styles.text, { fontFamily: getArabicFontFamily(font), fontSize: s(size), lineHeight: s(size * 1.7) }], font);
  const segments = React.useMemo(() => getWordSegments(verse), [verse]);
  const [starts, setStarts] = React.useState<number[] | null>(null);
  const [word, setWord] = React.useState<number | null>(null);

  // Timings load only once the verse is recited (one download per reciter, cached by the service)
  React.useEffect(() => {
    if (!active) return;
    let cancelled = false;
    void getVerseWordStarts(reciterId, verse.surahNumber, verse.number).then(result => {
      if (!cancelled) setStarts(result?.length === segments.length ? result : null);
    });
    return () => { cancelled = true; };
  }, [active, reciterId, verse.surahNumber, verse.number, segments.length]);

  React.useEffect(() => {
    if (!active || !starts) { setWord(null); return; }
    const timer = setInterval(() => {
      const position = positionRef.current;
      if (!position || position.verse !== verse.number) return;
      // The player reports its position every few hundred ms; extrapolate from the clock in between
      const ms = position.positionMs + (position.playing ? Date.now() - position.at : 0);
      setWord(getActiveWordIndex(starts, ms));
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [active, starts, positionRef, verse.number]);

  if (word === null) return <Text style={textStyle}>{getSpacedArabicText(verse)}</Text>;
  return (
    <Text style={textStyle}>
      {segments.map((segment, i) => (
        <Text key={i} style={i === word ? styles.word : undefined}>
          {segment.arabic}{i < segments.length - 1 ? ' ' : ''}
        </Text>
      ))}
    </Text>
  );
}

const styles = StyleSheet.create({
  text: { color: colors.text, textAlign: 'center', writingDirection: 'rtl' },
  word: { color: colors.accent },
});
