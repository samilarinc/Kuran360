import AsyncStorage from '@react-native-async-storage/async-storage';
import type { TFunction } from 'i18next';
import { Platform } from 'react-native';
import { CURRENT_VERSION, getSurahsList } from '@/data/quranData';
import { loadInstalledPacks, withPackTranslations } from '@/services/translationPacks';
import { sqliteHelper } from '@/services/sqliteService';
import { getSurahNameByNumber } from '@/utils/surahName';
import { OFFLINE_AUDIO_DIR } from '@/services/offlineAudio';
import { KURAN360_COUNTERPART, Reciter, getReciterListName } from '@/constants/reciters';
import { AndroidAuto, AutoCarChanges, AutoPlayMode, AutoState } from '../../modules/android-auto';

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

/** Settings changed in the car since the last call; empty when none */
export const takeAndroidAutoChanges = (): AutoCarChanges => {
    if (!AndroidAuto) return {};
    try {
        return JSON.parse(AndroidAuto.takeCarChanges());
    } catch {
        return {};
    }
};
