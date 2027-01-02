import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFonts } from 'expo-font';
import { BUNDLED_FONTS } from '../../src/constants/fonts';
import '../../src/i18n';
import { colors } from './theme';
import { usePrayerData } from './hooks/usePrayerData';
import { nextRamadanMeal } from './services/ramadan';
import { PRAYER_KEYS, formatCountdown, getPrayerStatus } from '../../src/services/prayerTimes';
import SideMenu, { MenuItem } from './components/SideMenu';
import EsmaulHusnaScreen from './screens/EsmaulHusnaScreen';
import QuranScreen from './screens/QuranScreen';
import RandomVerseScreen from './screens/RandomVerseScreen';
import PrayerTimesScreen from './screens/PrayerTimesScreen';

type Section = 'quran' | 'randomVerse' | 'prayerTimes' | 'esmaulHusna';
const SECTIONS: Section[] = ['quran', 'randomVerse', 'prayerTimes', 'esmaulHusna'];

export default function App() {
  const { t } = useTranslation();
  const [fontsLoaded] = useFonts(BUNDLED_FONTS);
  const [active, setActive] = React.useState<Section>('quran');
  const [immersive, setImmersive] = React.useState(false);
  // A verse chosen elsewhere that the Quran section should open at
  const [openAt, setOpenAt] = React.useState<{ number: number; verse: number } | null>(null);
  const prayer = usePrayerData();
  const footer = React.useMemo(() => {
    if (!prayer.times) return [];
    const status = getPrayerStatus(prayer.times, prayer.now, prayer.location.zone);
    const meal = nextRamadanMeal(prayer.times, prayer.now, prayer.location.zone);
    const lines = [];
    if (status) lines.push({ label: t('prayerTimesScreen.timeRemaining', { label: t(`prayerTimesScreen.prayers.${PRAYER_KEYS[status.nextIndex]}`) }), value: formatCountdown(status.nextAt.getTime() - prayer.now.getTime()) });
    if (meal) lines.push({ label: t(meal.key === 'iftar' ? 'tv.untilIftar' : 'tv.untilSahur'), value: formatCountdown(meal.at.getTime() - prayer.now.getTime()) });
    return lines;
  }, [prayer.times, prayer.now, t, prayer.location.zone]);
  const items: MenuItem[] = SECTIONS.map(key => ({ key, label: t(`tv.menu.${key}`) }));
  if (!fontsLoaded) return <View style={styles.root} />;
  return (
    <View style={styles.root}>
      {!immersive && <SideMenu items={items} active={active} onSelect={key => { setOpenAt(null); setActive(key as Section); }} footer={footer} />}
      <View style={styles.content}>
        {active === 'quran' ? <QuranScreen onImmersive={setImmersive} openAt={openAt} />
          : active === 'randomVerse' ? <RandomVerseScreen onGoTo={(number, verse) => { setOpenAt({ number, verse }); setActive('quran'); }} />
          : active === 'esmaulHusna' ? <EsmaulHusnaScreen onImmersive={setImmersive} />
          : <PrayerTimesScreen data={prayer} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, flexDirection: 'row', backgroundColor: colors.bg },
  content: { flex: 1 },
});
