import type { TFunction } from 'i18next';
import * as FileSystem from 'expo-file-system/legacy';
import { getStoredDataVersion, getSurahsList, hasAnyData, readSurahVerses } from '@/data/quranData';
import {
    DEFAULT_MODEL_ID, getDownloadedModels, getLocalPath, getModelDir, getSelectedModelId, getVerseModel, SITE, VERSE_SOUNDS_PATH,
} from '@/services/verseModels';
import type { Verse } from '@/types';
import { getSpacedArabicText } from '@/utils/arabicText';
import { getSurahName } from '@/utils/surahName';
import { QuranSpeech } from '../../modules/quran-speech';

/**
 * What the Quick Settings tile of Verse Shazam needs (VerseTileData.kt in modules/quran-speech): it listens without
 * starting the app, so the verses, the picked speech model and the texts in the app's language are left in files for it.
 */

const DIR = `${FileSystem.documentDirectory}verse-tile/`;
const CONFIG = `${DIR}config.json`;
const VERSES = `${DIR}verses.tsv`;
/** Raised when the lines of verses.tsv change */
const FORMAT = 1;

export const isVerseTileAvailable = !!QuranSpeech?.hasVerseTile;

/** Replaces a file in one step, so the tile never reads half of it. */
const replaceFile = async (path: string, content: string) => {
    await FileSystem.writeAsStringAsync(`${path}.part`, content);
    await FileSystem.moveAsync({ from: `${path}.part`, to: path });
};

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

export const toTileLine = (verse: Verse, translation: string): string =>
    [
        verse.surahNumber,
        verse.number,
        oneLine(getSpacedArabicText(verse)),
        oneLine(verse.allTranslations?.[translation] || verse.translation),
    ].join('\t');

const sync = async (translation: string, t: TFunction): Promise<void> => {
    const [saved, downloaded] = await Promise.all([getSelectedModelId(), getDownloadedModels()]);
    const id = saved && downloaded.has(saved) ? saved : DEFAULT_MODEL_ID;
    if (!downloaded.has(id) || !(await hasAnyData())) return;
    const model = getVerseModel(id);

    const config = JSON.stringify({
        verses: [FORMAT, await getStoredDataVersion(), translation].join('|'),
        model: {
            dir: getModelDir(model),
            ...(model.hearsSounds && {
                network: model.files[0].split('/').pop(),
                sounds: decodeURI(getLocalPath(SITE + VERSE_SOUNDS_PATH)).replace(/^file:\/\//, ''),
            }),
        },
        texts: {
            listening: t('verseFinder.tile.listening'),
            searching: t('verseFinder.recognizing'),
            notFound: t('verseFinder.tile.notFound'),
            failed: t('verseFinder.tile.failed'),
            // The tile fills in the number itself
            others: t('verseFinder.tile.others', { count: '{{count}}' as unknown as number }),
            again: t('verseFinder.tile.again'),
            open: t('verseFinder.tile.open'),
            stop: t('verseFinder.stop'),
            close: t('common.close'),
        },
        surahs: getSurahsList().map(surah => getSurahName(t, surah)),
    });
    const written = (await FileSystem.getInfoAsync(CONFIG)).exists ? await FileSystem.readAsStringAsync(CONFIG) : null;
    if (written === config) return;

    await FileSystem.makeDirectoryAsync(DIR, { intermediates: true });
    if (!written || JSON.parse(written).verses !== JSON.parse(config).verses) {
        const lines: string[] = [];
        for (const { number, verseCount } of getSurahsList()) {
            const verses = await readSurahVerses(number);
            if (verses.length < verseCount) return;
            lines.push(...verses.map(verse => toTileLine(verse, translation)));
        }
        await replaceFile(VERSES, `${lines.join('\n')}\n`);
    }
    await replaceFile(CONFIG, config);
};

let syncing: Promise<void> = Promise.resolve();

/** Brings the tile's files up to date; does nothing when they are, or until the verses and a model are on the device. */
export const syncVerseTile = (translation: string, t: TFunction): Promise<void> => {
    if (!isVerseTileAvailable) return Promise.resolve();
    syncing = syncing.catch(() => { }).then(() => sync(translation, t));
    return syncing;
};
