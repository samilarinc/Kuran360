import AsyncStorage from '@react-native-async-storage/async-storage';
import type { TFunction } from 'i18next';
import { Platform } from 'react-native';
import { CURRENT_VERSION, getSurahsList } from '@/data/quranData';
import { loadInstalledPacks, withPackTranslations } from '@/services/translationPacks';
import { sqliteHelper } from '@/services/sqliteService';
import { getSurahNameByNumber } from '@/utils/surahName';
import { OFFLINE_AUDIO_DIR } from '@/services/offlineAudio';
import { AVAILABLE_RECITERS, KURAN360_COUNTERPART, Reciter, getReciterListName } from '@/constants/reciters';
import { AndroidAuto, AutoCarChanges, AutoPlayback, AutoPlayMode, AutoState } from '../../modules/android-auto';

export type { AutoPlayback };

/**
 * Android Auto (modules/android-auto): the car browses and recites the Quran on its own, from the
 * state and the translation sent here. Settings picked in the car come back through takeCarChanges.
 */

export const isAndroidAutoAvailable = Platform.OS === 'android' && !!AndroidAuto;

const MEAL_KEY = 'androidAutoMeal';

export interface AndroidAutoSettings {
    reciters: Reciter[];
    reciterId: string;
    speed: number;
    mode: AutoPlayMode;
    /** Verses saved in the app, newest first */
    bookmarks: { surahNumber: number; verseNumber: number }[];
}

/**
 * The reciters the car can play. Builds from before EveryAyah only reach kuran360.com, so there the EveryAyah
 * reciters are left out and a chosen one plays as the same voice from kuran360.com (or the car's first reciter).
 */
const carReciters = (reciters: Reciter[], reciterId: string): { reciters: AutoState['reciters']; reciterId: string } => {
    const playable = AndroidAuto?.supportsReciterUrls?.() ? reciters : reciters.filter(reciter => reciter.source === 'kuran360');
    return {
        reciters: playable.map(reciter => ({ id: reciter.id, name: getReciterListName(reciter), folder: reciter.folder })),
        reciterId: playable.some(reciter => reciter.id === reciterId) ? reciterId : KURAN360_COUNTERPART[reciterId] ?? reciterId,
    };
};

export const syncAndroidAutoState = async (settings: AndroidAutoSettings, t: TFunction): Promise<void> => {
    if (!AndroidAuto) return;
    const state: AutoState = {
        surahs: getSurahsList().map(surah => getSurahNameByNumber(t, surah.number)),
        ...carReciters(settings.reciters, settings.reciterId),
        speed: settings.speed,
        mode: settings.mode,
        bookmarks: settings.bookmarks.map(bookmark => [bookmark.surahNumber, bookmark.verseNumber] as [number, number]),
        // The car plays a downloaded verse from its file (same layout as localVersePath)
        audioDir: OFFLINE_AUDIO_DIR ?? undefined,
        labels: {
            offline: t('androidAuto.offline'),
            resume: t('androidAuto.resume'),
            recents: t('androidAuto.recents'),
            saved: t('androidAuto.saved'),
            playAll: t('androidAuto.playAll'),
            prevSurah: t('androidAuto.prevSurah'),
            nextSurah: t('androidAuto.nextSurah'),
            repeatVerse: t('androidAuto.repeatVerse'),
            surahs: t('androidAuto.surahs'),
            juz: t('androidAuto.juz'),
            juzN: t('androidAuto.juzN', { n: '%d' }),
            settings: t('androidAuto.settings'),
            reciter: t('androidAuto.reciter'),
            speed: t('androidAuto.speed'),
            playMode: t('androidAuto.playMode'),
            verseN: t('androidAuto.verseN', { n: '%d' }),
            verseCount: t('androidAuto.verseCount', { n: '%d' }),
            modes: {
                nextSurah: t('androidAuto.modes.nextSurah'),
                loopSurah: t('androidAuto.modes.loopSurah'),
                loopVerse: t('androidAuto.modes.loopVerse'),
                stopAtEnd: t('androidAuto.modes.stopAtEnd'),
            },
        },
    };
    await AndroidAuto.setState(JSON.stringify(state));
};

/**
 * Sends the translation shown with the verse in the car. 6236 verses, so only when the translation or
 * the Quran data changed. Returns false while the Quran data isn't downloaded yet (the caller retries).
 */
export const syncAndroidAutoMeal = async (translation: string): Promise<boolean> => {
    if (!AndroidAuto) return true;
    const key = `${translation}|${CURRENT_VERSION}`;
    if ((await AsyncStorage.getItem(MEAL_KEY)) === key) return true;

    await loadInstalledPacks();
    const meal: Record<string, string[]> = {};
    for (const surah of getSurahsList()) {
        const verses = await sqliteHelper.getSurahVerses(surah.number);
        if (verses.length === 0) return false;
        meal[surah.number] = verses.map(verse => {
            const translations = withPackTranslations(verse.surah_number, verse.verse_number, verse.translations);
            return translations?.[translation] || Object.values(translations || {})[0] || '';
        });
    }
    await AndroidAuto.setMeal(JSON.stringify(meal));
    await AsyncStorage.setItem(MEAL_KEY, key);
    return true;
};

const CAR_MODES: AutoPlayMode[] = ['nextSurah', 'loopSurah', 'loopVerse', 'stopAtEnd'];

/** Settings changed in the car since the last call; empty when none. Other apps can reach the car's player, so only values the app knows pass. */
export const takeAndroidAutoChanges = (): AutoCarChanges => {
    if (!AndroidAuto) return {};
    try {
        const changes = JSON.parse(AndroidAuto.takeCarChanges()) as AutoCarChanges;
        return {
            ...(AVAILABLE_RECITERS.some(reciter => reciter.id === changes.reciterId) && { reciterId: changes.reciterId }),
            ...(typeof changes.speed === 'number' && changes.speed >= 0.5 && changes.speed <= 2 && { speed: changes.speed }),
            ...(changes.mode && CAR_MODES.includes(changes.mode) && { mode: changes.mode }),
        };
    } catch {
        return {};
    }
};

/** What the car plays now (surah, verse, playing or paused), or null; null too on builds without it */
export const getAndroidAutoPlayback = (): AutoPlayback | null => {
    if (!isAndroidAutoAvailable || !AndroidAuto?.getAutoPlayback) return null;
    try {
        const playback = AndroidAuto.getAutoPlayback();
        return playback?.surah && playback.verse ? playback : null;
    } catch {
        return null;
    }
};

/** Calls `listener` whenever what the car plays changes (null: nothing queued); returns the unsubscribe function */
export const subscribeAndroidAutoPlayback = (listener: (playback: AutoPlayback | null) => void): (() => void) => {
    if (!isAndroidAutoAvailable || !AndroidAuto?.addListener || !AndroidAuto.getAutoPlayback) return () => { };
    try {
        const subscription = AndroidAuto.addListener('onAutoPlayback', event => {
            listener(event?.surah && event.verse
                ? { surah: event.surah, verse: event.verse, isPlaying: !!event.isPlaying, position: event.position ?? 0, duration: event.duration ?? 0 }
                : null);
        });
        return () => subscription.remove();
    } catch {
        return () => { };
    }
};

/** Pauses the car's player (the phone takes over playback) */
export const pauseAndroidAutoPlayback = () => {
    if (!isAndroidAutoAvailable || !AndroidAuto?.pauseAutoPlayback) return;
    AndroidAuto.pauseAutoPlayback().catch(() => { });
};

/** Resumes the car's player */
export const resumeAndroidAutoPlayback = () => {
    if (!isAndroidAutoAvailable || !AndroidAuto?.resumeAutoPlayback) return;
    AndroidAuto.resumeAutoPlayback().catch(() => { });
};

/** True while a car is connected to the app (Android Auto): the phone then plays through the car's player */
export const isAndroidAutoActive = (): boolean => {
    if (!isAndroidAutoAvailable || !AndroidAuto?.isAutoActive || !AndroidAuto.playOnAuto) return false;
    try {
        return AndroidAuto.isAutoActive();
    } catch {
        return false;
    }
};

/** Plays a verse in the car's player, its surah on from it; false when this build can't */
export const playOnAndroidAuto = (surah: number, verse: number): boolean => {
    if (!isAndroidAutoAvailable || !AndroidAuto?.playOnAuto) return false;
    AndroidAuto.playOnAuto(surah, verse).catch(() => { });
    return true;
};

/** Next or previous verse in the car's queue; false when this build can't */
export const skipAndroidAutoPlayback = (forward: boolean): boolean => {
    if (!isAndroidAutoAvailable || !AndroidAuto?.skipAutoPlayback) return false;
    AndroidAuto.skipAutoPlayback(forward).catch(() => { });
    return true;
};
