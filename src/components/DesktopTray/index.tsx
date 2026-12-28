import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useGlobalAudio } from '@/contexts/AudioContext';
import { useNavigationHelpers } from '@/contexts/NavigationContext';
import { useSettings } from '@/contexts/SettingsContext';
import { useUserData } from '@/contexts/UserDataContext';
import { useToday } from '@/hooks/useToday';
import { desktopBridge, DesktopTrayItem } from '@/services/desktopBridge';
import { loadDesktopSound } from '@/services/desktopPrayerNotification';
import { fetchPrayerTimes, findPrayerLocation, formatLocationName, getPrayerStatus, PRAYER_KEYS } from '@/services/prayerTimes';
import { PrayerTime } from '@/types';
import { getSurahNameByNumber } from '@/utils/surahName';

const TICK_MS = 15_000;

const pad = (n: number) => String(n).padStart(2, '0');

/** Fills the tray menu of the desktop app (desktop/tray.js) and answers its clicks; shows nothing itself */
export const DesktopTray: React.FC<{ onOpenPrayerTimes: () => void }> = ({ onOpenPrayerTimes }) => {
    const bridge = desktopBridge();
    const { t, i18n } = useTranslation();
    const { settings } = useSettings();
    const { lastRead } = useUserData();
    const { audioState, pause, resume } = useGlobalAudio();
    const { goToSurahVerse } = useNavigationHelpers();
    const today = useToday();
    const locationId = settings.prayerLocation?.id;
    const [times, setTimes] = useState<PrayerTime[] | null>(null);
    const [now, setNow] = useState(() => new Date());

    useEffect(() => {
        setTimes(null);
        if (!bridge?.setTray) return;
        let cancelled = false;
        fetchPrayerTimes(findPrayerLocation(locationId))
            .then(loaded => { if (!cancelled) setTimes(loaded); })
            .catch(error => console.warn('Prayer times for the tray failed:', error));
        return () => { cancelled = true; };
    }, [bridge, locationId, today]);

    useEffect(() => {
        if (!times) return;
        setNow(new Date());
        const timer = setInterval(() => setNow(new Date()), TICK_MS);
        return () => clearInterval(timer);
    }, [times]);

    const items: DesktopTrayItem[] = [];
    const status = times && getPrayerStatus(times, now);
    if (status) {
        const minutes = Math.max(0, Math.ceil((status.nextAt.getTime() - now.getTime()) / 60_000));
        items.push({
            id: 'prayer',
            opens: true,
            label: t(minutes < 60 ? 'desktopTray.prayerMinutes' : 'desktopTray.prayerHours', {
                prayer: t(`prayerTimesScreen.prayers.${PRAYER_KEYS[status.nextIndex]}`),
                time: `${pad(status.nextAt.getHours())}:${pad(status.nextAt.getMinutes())}`,
                place: formatLocationName(findPrayerLocation(locationId)),
                hours: Math.floor(minutes / 60),
                minutes: minutes % 60,
            }),
        });
    } else {
        items.push({ id: 'prayer', opens: true, label: t('desktopTray.prayerTimes') });
    }
    const position = lastRead[0];
    if (position) {
        const place = `${getSurahNameByNumber(t, position.surahNumber)} ${position.verseNumber}`;
        items.push({ id: 'read', opens: true, label: t('desktopTray.read', { place }) });
    }
    if (audioState.currentVerse) {
        items.push({ id: 'audio', opens: false, label: audioState.isPlaying ? t('desktopTray.pause') : t('desktopTray.resume') });
    }

    // One's own sound of a prayer alert, an adhan perhaps
    const adhan = useRef<HTMLAudioElement | null>(null);
    const [adhanPlaying, setAdhanPlaying] = useState(false);
    if (adhanPlaying) items.push({ id: 'stopSound', opens: false, label: t('desktopTray.stopSound') });
    const stopSound = () => {
        adhan.current?.pause();
        adhan.current = null;
        setAdhanPlaying(false);
    };
    const playSound = async (name: string) => {
        const url = await loadDesktopSound(name);
        if (!url) return;
        if (audioState.isPlaying) await pause();
        stopSound();
        const sound = new Audio(url);
        adhan.current = sound;
        sound.onended = sound.onerror = () => { if (adhan.current === sound) stopSound(); };
        setAdhanPlaying(true);
        await sound.play();
    };
    const onAlertSound = useRef(playSound);
    onAlertSound.current = playSound;
    useEffect(() => bridge?.onAlertSound?.(name => {
        onAlertSound.current(name).catch(error => console.warn('The alert sound could not be played:', error));
    }), [bridge]);

    const actions = useRef<Record<string, () => void>>({});
    actions.current = {
        // Also a click on the alert itself
        prayer: () => { stopSound(); onOpenPrayerTimes(); },
        stopSound,
        read: () => { if (position) void goToSurahVerse(position.surahNumber, position.verseNumber - 1); },
        audio: () => { void (audioState.isPlaying ? pause() : resume()); },
    };
    useEffect(() => bridge?.onTray?.(id => actions.current[id]?.()), [bridge]);

    const sent = JSON.stringify(items);
    useEffect(() => { bridge?.setTray?.(JSON.parse(sent), i18n.language); }, [bridge, sent, i18n.language]);

    return null;
};
