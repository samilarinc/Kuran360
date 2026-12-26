import React from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  PRAYER_KEYS, PRAYER_LOCATIONS, PrayerLocation, findPrayerLocation, formatLocationName, formatPrayerDate, getPrayerStatus, formatCountdown,
} from '../../../src/services/prayerTimes';
import { colors, fontSize, s } from '../theme';
import Focusable from '../components/Focusable';
import { cancelPrayerAlerts, ensureAlertPermission, loadAlertsEnabled, saveAlertsEnabled, schedulePrayerAlerts } from '../services/prayerAlerts';
import { nextRamadanMeal } from '../services/ramadan';
import type { PrayerData } from '../hooks/usePrayerData';
import PickerOverlay from '../components/PickerOverlay';

const PROVINCES = PRAYER_LOCATIONS.filter(l => !l.districtName);

/** A wall-clock style screen: the time, the countdown to the next prayer and today's six times */
export default function PrayerTimesScreen({ data }: { data: PrayerData }) {
  const { t, i18n } = useTranslation();
  const { locationId, location, times, failed, now, reload: load, setLocation } = data;
  const [picking, setPicking] = React.useState(false);
  const [province, setProvince] = React.useState<string | null>(null);
  const [help, setHelp] = React.useState(false);
  const [alerts, setAlerts] = React.useState(false);

  React.useEffect(() => { void loadAlertsEnabled().then(setAlerts); }, []);

  const toggleAlerts = async () => {
    if (alerts) {
      setAlerts(false);
      saveAlertsEnabled(false).catch(() => { });
      cancelPrayerAlerts().catch(() => { });
    } else if (await ensureAlertPermission()) {
      setAlerts(true);
      saveAlertsEnabled(true).catch(() => { });
    }
  };

  // Keep the scheduled notifications in step with the location and the day
  React.useEffect(() => {
    if (!alerts || !times) return;
    schedulePrayerAlerts(
      times,
      key => t(`prayerTimesScreen.prayers.${key}`),
      formatLocationName(findPrayerLocation(locationId)),
      prayer => t('tv.alertBody', { prayer }),
    ).catch(() => { });
  }, [alerts, times, locationId, t]);

  const choose = (picked: PrayerLocation) => {
    setLocation(picked);
    setPicking(false);
    setProvince(null);
  };
  const closePicker = () => {
    if (province) setProvince(null);
    else setPicking(false);
  };

  const status = times ? getPrayerStatus(times, now) : null;
  const ramadan = times ? nextRamadanMeal(times, now) : null;

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Focusable style={styles.locationButton} hasTVPreferredFocus onPress={() => setPicking(true)}>
          <Text style={styles.location}>{formatLocationName(location)}</Text>
          <Text style={styles.change}>{t('prayerTimesScreen.changeLocation')}</Text>
        </Focusable>
        <Focusable style={styles.locationButton} onPress={toggleAlerts}>
          <Text style={styles.location}>{t(alerts ? 'tv.alertsOn' : 'tv.alertsOff')}</Text>
        </Focusable>
        <Focusable style={styles.locationButton} onPress={() => setHelp(true)}>
          <Text style={styles.location}>{t('tv.screensaver.button')}</Text>
        </Focusable>
        <View style={styles.dates}>
          <Text style={styles.date}>{formatPrayerDate(now, i18n.language)}</Text>
          {status && <Text style={styles.hijri}>{status.today.hicri}</Text>}
        </View>
      </View>

      {failed || (times && !status) ? (
        <View style={styles.center}>
          <Text style={styles.message}>{t('prayerTimesScreen.loadErrorMessage')}</Text>
          <Focusable style={styles.retry} onPress={load}><Text style={styles.retryText}>{t('prayerTimesScreen.retry')}</Text></Focusable>
        </View>
      ) : !times ? (
        <View style={styles.center}><ActivityIndicator size="large" color={colors.accent} /></View>
      ) : status && (
        <>
          <View style={styles.clock}>
            <Text style={styles.remaining}>
              {t('prayerTimesScreen.timeRemaining', { label: t(`prayerTimesScreen.prayers.${PRAYER_KEYS[status.nextIndex]}`) })}
            </Text>
            <Text style={styles.countdown}>{formatCountdown(status.nextAt.getTime() - now.getTime())}</Text>
            {ramadan && (
              <>
                <Text style={styles.remaining}>{t(ramadan.key === 'iftar' ? 'tv.untilIftar' : 'tv.untilSahur')}</Text>
                <Text style={styles.ramadanCountdown}>{formatCountdown(ramadan.at.getTime() - now.getTime())}</Text>
              </>
            )}
          </View>
          <View style={styles.row}>
            {PRAYER_KEYS.map((key, i) => (
              <View key={key} style={[styles.tile, i === status.currentIndex && styles.tileCurrent]}>
                <Text style={[styles.tileName, i === status.currentIndex && styles.tileTextCurrent]}>{t(`prayerTimesScreen.prayers.${key}`)}</Text>
                <Text style={[styles.tileTime, i === status.currentIndex && styles.tileTextCurrent]}>{status.today[key]}</Text>
              </View>
            ))}
          </View>
        </>
      )}

      {help && (
        <PickerOverlay title={t('tv.screensaver.title')} onClose={() => setHelp(false)}>
          <View style={styles.steps}>
            {(t('tv.screensaver.steps', { returnObjects: true }) as string[]).map((step, i) => (
              <Text key={i} style={styles.step}>{i + 1}. {step}</Text>
            ))}
          </View>
          <Focusable style={styles.retry} hasTVPreferredFocus onPress={() => setHelp(false)}>
            <Text style={styles.retryText}>{t('common.ok')}</Text>
          </Focusable>
        </PickerOverlay>
      )}

      {picking && (
        <PickerOverlay title={province ?? t('prayerTimesScreen.selectLocation')} onClose={closePicker}>
          <FlatList
            data={province ? PRAYER_LOCATIONS.filter(l => l.cityName === province) : PROVINCES}
            keyExtractor={l => l.id}
            contentContainerStyle={styles.listEnd}
            renderItem={({ item }) => (
              <Focusable
                style={styles.option}
                focusedStyle={styles.noZoom}
                hasTVPreferredFocus={item.id === location.id}
                onPress={() => {
                  // A province with districts opens its own list (the province itself comes first in it)
                  if (!province && PRAYER_LOCATIONS.some(l => l.cityName === item.cityName && l.districtName)) setProvince(item.cityName);
                  else choose(item);
                }}>
                <Text style={[styles.optionText, item.id === location.id && styles.optionActive]}>
                  {province && !item.districtName ? item.cityName : formatLocationName(item)}
                </Text>
              </Focusable>
            )}
          />
        </PickerOverlay>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: s(56) },
  header: { flexDirection: 'row', alignItems: 'center', gap: s(24) },
  locationButton: { backgroundColor: colors.surface, paddingVertical: s(14), paddingHorizontal: s(28) },
  location: { color: colors.text, fontSize: fontSize.menu },
  change: { color: colors.textMuted, fontSize: fontSize.caption - s(4) },
  dates: { marginLeft: 'auto', alignItems: 'flex-end', flexShrink: 1 },
  date: { color: colors.text, fontSize: fontSize.body },
  hijri: { color: colors.accent, fontSize: fontSize.body },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: s(24) },
  message: { color: colors.textMuted, fontSize: fontSize.body },
  retry: { backgroundColor: colors.surface, paddingVertical: s(16), paddingHorizontal: s(40) },
  retryText: { color: colors.text, fontSize: fontSize.body },
  clock: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  remaining: { color: colors.textMuted, fontSize: fontSize.menu },
  countdown: { color: colors.accent, fontSize: s(200), fontWeight: '200' },
  ramadanCountdown: { color: colors.accent, fontSize: s(80), fontWeight: '300' },
  row: { flexDirection: 'row', gap: s(16) },
  tile: { flex: 1, backgroundColor: colors.surface, borderRadius: s(16), paddingVertical: s(24), alignItems: 'center', gap: s(8), borderWidth: s(3), borderColor: 'transparent' },
  tileCurrent: { borderColor: colors.accent, backgroundColor: colors.surfaceFocused },
  tileName: { color: colors.textMuted, fontSize: fontSize.body },
  tileTime: { color: colors.text, fontSize: fontSize.title },
  tileTextCurrent: { color: colors.accent },
  steps: { gap: s(20), marginBottom: s(40) },
  step: { color: colors.text, fontSize: fontSize.menu },
  listEnd: { paddingBottom: s(96) },
  option: { backgroundColor: colors.surface, padding: s(24), marginBottom: s(12) },
  optionText: { color: colors.text, fontSize: fontSize.menu },
  optionActive: { color: colors.accent },
  noZoom: { transform: [{ scale: 1 }] },
});
