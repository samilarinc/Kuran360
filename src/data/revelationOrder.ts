/**
 * Surah numbers in the order they were revealed, as Diyanet's tafsir "Kur'an Yolu" gives it in each surah's
 * introduction. It is the same for all 114 surahs as the common order of the 1924 Cairo mushaf (Tanzil, quran.com).
 */
export const SURAHS_BY_REVELATION = [
  96, 68, 73, 74, 1, 111, 81, 87, 92, 89, 93, 94, 103, 100, 108, 102, 107, 109, 105, 113,
  114, 112, 53, 80, 97, 91, 85, 95, 106, 101, 75, 104, 77, 50, 90, 86, 54, 38, 7, 72,
  36, 25, 35, 19, 20, 56, 26, 27, 28, 17, 10, 11, 12, 15, 6, 37, 31, 34, 39, 40,
  41, 42, 43, 44, 45, 46, 51, 88, 18, 16, 71, 14, 21, 23, 32, 52, 67, 69, 70, 78,
  79, 82, 84, 30, 29, 83, 2, 8, 3, 33, 60, 4, 99, 57, 47, 13, 55, 76, 65, 98,
  59, 24, 22, 63, 58, 49, 66, 64, 61, 62, 48, 5, 9, 110,
];

/** 1 for the first surah revealed (Alak), 114 for the last (Nasr) */
export const revelationOrderOf = (surahNumber: number): number => SURAHS_BY_REVELATION.indexOf(surahNumber) + 1;
