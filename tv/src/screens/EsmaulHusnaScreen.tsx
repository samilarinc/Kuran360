import React from 'react';
import { BackHandler, FlatList, StyleSheet, Text, useTVEventHandler, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { DIVINE_NAMES } from '../../../src/data/esmaulHusna';
import { getArabicFontFamily, withArabicMarkRoom } from '../../../src/constants/fonts';
import { colors, fontSize, s } from '../theme';
import Focusable from '../components/Focusable';
import { useReaderFont } from '../hooks/useReaderFont';

const COLUMNS = 3;

/** The 99 names as a grid; selecting one opens it full screen, left/right steps through the names, back returns */
export default function EsmaulHusnaScreen({ onImmersive }: { onImmersive: (immersive: boolean) => void }) {
  const { t } = useTranslation();
  const { font } = useReaderFont();
  const [selected, setSelected] = React.useState<number | null>(null);

  // The detail view takes the whole screen
  React.useEffect(() => {
    onImmersive(selected !== null);
    return () => onImmersive(false);
  }, [selected, onImmersive]);

  const step = React.useCallback((delta: number) => {
    setSelected(n => (n === null ? n : ((n - 1 + delta + DIVINE_NAMES.length) % DIVINE_NAMES.length) + 1));
  }, []);

  useTVEventHandler(event => {
    if (selected === null) return;
    if (event.eventType === 'right') step(1);
    else if (event.eventType === 'left') step(-1);
  });

  React.useEffect(() => {
    if (selected === null) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setSelected(null); return true; });
    return () => sub.remove();
  }, [selected]);

  const arabicStyle = (size: number) => withArabicMarkRoom(
    [styles.arabic, { fontFamily: getArabicFontFamily(font), fontSize: s(size), lineHeight: s(size * 1.7) }], font);

  if (selected !== null) {
    const name = DIVINE_NAMES[selected - 1];
    return (
      <View style={styles.detail}>
        <View style={styles.top}>
          <Text style={styles.topTitle}>{t('tv.menu.esmaulHusna')}</Text>
          <Text style={styles.counter}>{selected} / {DIVINE_NAMES.length}</Text>
        </View>
        <Focusable style={styles.stage} focusedStyle={styles.noZoom} hasTVPreferredFocus>
          {() => (
            <View style={styles.stageContent}>
              <Text style={arabicStyle(200)}>{name.arabic}</Text>
              <Text style={styles.reading}>{t(`esmaulHusna.names.${name.number}.name`)}</Text>
              <Text style={styles.meaning}>{t(`esmaulHusna.names.${name.number}.meaning`)}</Text>
            </View>
          )}
        </Focusable>
      </View>
    );
  }

  return (
    <FlatList
      data={DIVINE_NAMES}
      keyExtractor={n => String(n.number)}
      numColumns={COLUMNS}
      contentContainerStyle={styles.list}
      columnWrapperStyle={styles.row}
      renderItem={({ item }) => (
        <Focusable style={styles.card} onPress={() => setSelected(item.number)}>
          <View style={styles.cardInner}>
            <Text style={styles.number}>{item.number}</Text>
            <Text style={styles.cardName} numberOfLines={1}>{t(`esmaulHusna.names.${item.number}.name`)}</Text>
            <Text style={styles.cardArabic}>{item.arabic}</Text>
          </View>
        </Focusable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: s(48), gap: s(20) },
  row: { gap: s(20) },
  card: { flex: 1, backgroundColor: colors.surface },
  cardInner: { flexDirection: 'row', alignItems: 'center', padding: s(24), gap: s(20) },
  number: { color: colors.accent, fontSize: fontSize.menu, width: s(64) },
  cardName: { color: colors.text, fontSize: fontSize.menu, flex: 1, flexShrink: 1 },
  cardArabic: { color: colors.text, fontSize: fontSize.title * 0.7 },
  detail: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'baseline', paddingHorizontal: s(64), paddingTop: s(32) },
  topTitle: { color: colors.text, fontSize: fontSize.menu },
  counter: { color: colors.textMuted, fontSize: fontSize.body, marginLeft: 'auto' },
  stage: { flex: 1, margin: s(48), backgroundColor: colors.surface },
  noZoom: { transform: [{ scale: 1 }] },
  stageContent: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: s(48), gap: s(24) },
  arabic: { color: colors.accent, textAlign: 'center' },
  reading: { color: colors.text, fontSize: fontSize.title },
  meaning: { color: colors.textMuted, fontSize: fontSize.body + s(6), textAlign: 'center', maxWidth: s(1300), lineHeight: s(52) },
});
