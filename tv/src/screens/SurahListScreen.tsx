import React from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getSurahsList } from '../../../src/data/quranData';
import { colors, fontSize, s } from '../theme';
import type { LastRead } from '../hooks/useLastRead';
import Focusable from '../components/Focusable';

const COLUMNS = 3;
const SURAHS = getSurahsList();

export default function SurahListScreen({ onSelect, lastRead }: { onSelect: (surahNumber: number, verse?: number) => void; lastRead: LastRead | null }) {
  const { t } = useTranslation();
  return (
    <FlatList
      data={SURAHS}
      keyExtractor={s => String(s.number)}
      numColumns={COLUMNS}
      contentContainerStyle={styles.list}
      ListHeaderComponent={lastRead && (
        <Focusable
          style={styles.resume}
          hasTVPreferredFocus
          onPress={() => onSelect(lastRead.surah, lastRead.verse)}>
          <View style={styles.resumeInner}>
            <Text style={styles.resumeTitle}>{t('tv.continueReading')}</Text>
            <Text style={styles.resumeText}>{t('tv.continueFrom', { surah: SURAHS[lastRead.surah - 1].name, verse: lastRead.verse })}</Text>
          </View>
        </Focusable>
      )}
      columnWrapperStyle={styles.row}
      renderItem={({ item }) => (
        <Focusable style={styles.card} onPress={() => onSelect(item.number)}>
          <View style={styles.inner}>
            <Text style={styles.number}>{item.number}</Text>
            <View style={styles.names}>
              <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
              <Text style={styles.meta} numberOfLines={1}>{item.revelationPlace} · {t('tv.verseCount', { count: item.verseCount })}</Text>
            </View>
            <Text style={styles.arabic}>{item.arabicName}</Text>
          </View>
        </Focusable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  resume: { backgroundColor: colors.surface, marginBottom: s(20) },
  resumeInner: { padding: s(28), gap: s(6) },
  resumeTitle: { color: colors.accent, fontSize: fontSize.caption },
  resumeText: { color: colors.text, fontSize: fontSize.title * 0.7 },
  list: { padding: s(48), gap: s(20) },
  row: { gap: s(20) },
  card: { flex: 1, backgroundColor: colors.surface },
  inner: { flexDirection: 'row', alignItems: 'center', padding: s(24), gap: s(20) },
  number: { color: colors.accent, fontSize: fontSize.menu, width: s(64) },
  names: { flex: 1, flexShrink: 1 },
  name: { color: colors.text, fontSize: fontSize.menu },
  meta: { color: colors.textMuted, fontSize: fontSize.caption },
  arabic: { color: colors.text, fontSize: fontSize.title * 0.7 },
});
