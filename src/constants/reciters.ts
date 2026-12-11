/** Where a reciter's per-verse files are served from */
export type ReciterSource = 'everyayah' | 'kuran360';

/** Order of the source groups in the reciter pickers */
export const RECITER_SOURCES: ReciterSource[] = ['everyayah', 'kuran360'];

export interface Reciter {
    id: string;
    name: string;
    /**
     * Folder of the per-verse files (<SSSAAA>.mp3): a folder on kuran360.com, or the absolute base URL
     * of a folder on another host (EveryAyah). getVerseAudioUrl handles both.
     */
    folder: string;
    source: ReciterSource;
    /**
     * Absolute base URL of an EveryAyah folder with whole-page recordings (PageMp3s/PageNNN.mp3, Medina mushaf
     * pages), for reading a page in one continuous file. Not always the verse folder: Maher's pages are in his
     * 64 kbps folder. Verse offsets within the pages: public/pageAudio/<folder name>.json.
     */
    pageAudioFolder?: string;
    /**
     * Full-surah recordings for reciters without page files: the page view then reads pages gaplessly from the surah
     * file, seeking to the page's first verse. baseUrl serves <NNN>.mp3 (absolute URL); timingsFile names
     * public/surahAudio/<timingsFile>.json with each verse's start (scripts/build_surah_audio_timings.py).
     */
    surahAudio?: { baseUrl: string; timingsFile: string };
}

const EVERYAYAH_BASE_URL = 'https://everyayah.com/data';

/** pageFolder: the EveryAyah folder with this voice's whole-page files (true = the verse folder), if any */
const everyAyah = (id: string, name: string, folder: string, pageFolder?: string | true): Reciter => ({
    id,
    name,
    folder: `${EVERYAYAH_BASE_URL}/${folder}`,
    source: 'everyayah',
    ...(pageFolder ? { pageAudioFolder: `${EVERYAYAH_BASE_URL}/${pageFolder === true ? folder : pageFolder}` } : {}),
});

const kuran360 = (id: string, name: string, folder: string): Reciter => ({ id, name, folder, source: 'kuran360' });

export const AVAILABLE_RECITERS: Reciter[] = [
    // everyayah.com recordings, streamed from their CDN (CORS open, so web fetches work too). Keep the page folders
    // in sync with scripts/build_page_audio_offsets.py. Yasser has no page files: his pages are read from his surah
    // files (quranicaudio.com, CORS open; keep in sync with scripts/build_surah_audio_timings.py).
    everyAyah('ea_alafasy', 'Mishary Rashid Alafasy', 'Alafasy_128kbps', true),
    everyAyah('ea_husary', 'Mahmoud Khalil Al-Husary', 'Husary_128kbps', true),
    everyAyah('ea_abdulbasit', 'Abdul Basit Abdul Samad', 'Abdul_Basit_Murattal_192kbps', true),
    everyAyah('ea_minshawi', 'Muhammad Siddiq Al-Minshawi', 'Minshawy_Murattal_128kbps', true),
    everyAyah('ea_shuraim', 'Saud Ash-Shuraim', 'Saood_ash-Shuraym_128kbps', true),
    everyAyah('ea_sudais', 'Abdul Rahman Al-Sudais', 'Abdurrahmaan_As-Sudais_192kbps', true),
    everyAyah('ea_ghamdi', 'Saad Al-Ghamdi', 'Ghamadi_40kbps', true),
    everyAyah('ea_ayyub', 'Muhammad Ayyub', 'Muhammad_Ayyoub_128kbps', true),
    everyAyah('ea_maher', 'Maher Al-Muaiqly', 'MaherAlMuaiqly128kbps', 'Maher_AlMuaiqly_64kbps'),
    {
        ...everyAyah('ea_yasser', 'Yasser Ad-Dussary', 'Yasser_Ad-Dussary_128kbps'),
        surahAudio: { baseUrl: 'https://download.quranicaudio.com/quran/yasser_ad-dussary', timingsFile: 'ea_yasser' },
    },

    // Served from kuran360.com
    kuran360('sudais', 'Abdul Rahman Al-Sudais', 'sudais_all_verse'),
    kuran360('abdulsamad', 'Abdul Basit Abdul Samad', 'abdulsamad_all_verse'),
    kuran360('nasser', 'Nasser Alqatami', 'nasser_all_verse'),
    kuran360('minshawi_murattal', 'Muhammad Siddiq Al-Minshawi - Murattal', 'minshawy_murattal_all_verse'),
    // kuran360('minshawi_mujawwad', 'Muhammad Siddiq Al-Minshawi - Mujawwad', 'minshawy_mujawwad_all_verse'),
    kuran360('abubakr', 'Abu Bakr Al-Shatri', 'abubakr_all_verse'),
    kuran360('ghamidi', 'Saad Al-Ghamdi', 'ghamidi_all_verse'),
    kuran360('yasser', 'Yasser Ad-Dussary', 'yasser_all_verse'),
    kuran360('maher', 'Maher Al-Muaiqly', 'maher_all_verse'),
];

/**
 * Reciter of new installs (an existing user's saved choice is kept).
 * Word-by-word highlighting only works for reciters with a public/wordTimings/<id>.json file (built by
 * scripts/build_word_timings.py); today that is 'sudais' and 'ea_alafasy'. Only switch the default to a reciter
 * whose timings are built and deployed, or new installs lose word highlighting.
 */
export const DEFAULT_RECITER_ID = 'ea_alafasy';

/** The same voice served from kuran360.com, for players that can only reach kuran360.com (older Android Auto builds) */
export const KURAN360_COUNTERPART: Record<string, string> = {
    ea_abdulbasit: 'abdulsamad',
    ea_minshawi: 'minshawi_murattal',
    ea_sudais: 'sudais',
    ea_maher: 'maher',
    ea_yasser: 'yasser',
};

/** Whether the page view can read a page as one continuous recording (page files, or surah files with timings) */
export const hasContinuousPageAudio = (reciter: Reciter | undefined): boolean =>
    !!reciter && (!!reciter.pageAudioFolder || !!reciter.surahAudio);

export const getReciter = (id: string): Reciter =>
    AVAILABLE_RECITERS.find(r => r.id === id) ?? AVAILABLE_RECITERS.find(r => r.id === DEFAULT_RECITER_ID)!;

/** Name with its source, for flat lists where both sources' recordings of one voice sit side by side (TV, Android Auto) */
export const getReciterListName = (reciter: Reciter): string =>
    reciter.source === 'everyayah' ? `${reciter.name} (EveryAyah)` : reciter.name;
