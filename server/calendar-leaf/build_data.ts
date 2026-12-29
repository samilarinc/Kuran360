/**
 * Gathers everything a leaf shows, except the dishes, into data.json for draw_leaves.py.
 * Run again after changing picks.json, names.json or events.json, and when Diyanet's next year is added to hijriCalendar.ts:
 *
 *   npx esbuild server/calendar-leaf/build_data.ts --bundle --platform=node --log-level=error --external:react-native | node - > server/calendar-leaf/data.json
 */
import { readFileSync, readdirSync } from 'fs';
import { diyanetHijriText, specialDaysBetween, SpecialDayId } from '../../src/utils/hijriCalendar';
import { getSpacedArabicText } from '../../src/utils/arabicText';
import picks from './picks.json';
import names from './names.json';
import events from './events.json';

const HADITHS = 'public/hadith-data/tr/';
const TRANSLATION = "Kur'an Yolu (Diyanet İşleri)";
const FIRST = new Date(2026, 11, 28);
/** The Hijri month starts up to here are Diyanet's own, not estimates */
const LAST = new Date(2027, 11, 31);
const COLLECTORS = /Buhârî|Müslim|Tirmizî|Ebû Dâvûd|Nesâî|İbn Mâce|Ahmed|Dârimî|Dârekutnî|Hâkim|Beyhakî/g;

/** Nights are written on the day whose evening they start */
const SPECIAL: Partial<Record<SpecialDayId, string>> = {
    hijriNewYear: 'Hicri yılbaşı', ashura: 'Aşure günü', mawlid: 'Bu gece Mevlid Kandili', regaib: 'Bu gece Regaib Kandili',
    miraj: 'Bu gece Miraç Kandili', berat: 'Bu gece Berat Kandili', ramadanStart: 'Bu gece ilk teravih', qadr: 'Bu gece Kadir Gecesi',
    ramadanArefe: 'Ramazan Bayramı arefesi', fitr: 'Ramazan Bayramı', arafah: 'Kurban Bayramı arefesi', adha: 'Kurban Bayramı',
};
const FEAST_DAYS: Partial<Record<SpecialDayId, number>> = { fitr: 3, adha: 4 };

const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plus = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

const titles = new Map<number, string>(json(`${HADITHS}index.json`).hadiths.map((h: [number, string]) => [h[0], h[1]]));
const details = new Map<number, { attribution: string }>(
    readdirSync(HADITHS).filter(f => /^\d.*\.json$/.test(f)).flatMap(f => json(HADITHS + f)).map((h: any) => [h.id, h]),
);
/** A hadith in Buhârî's other book must not look like it is from his Sahîh */
const source = (text: string) => (/muttefekun/i.test(text) ? 'Muttefekun aleyh' : /Müfred/.test(text) ? 'el-Edebü’l-Müfred' : text.split(' - ')[0].match(COLLECTORS)?.join(', ') ?? '');
const hadith = (id: number) => {
    const text = titles.get(id), from = source(details.get(id)?.attribution ?? '');
    if (!text || !from) throw new Error(`hadith ${id}`);
    return [text.replace(/^[«»"“”' ]+|[«»"“” ]+$/g, ''), from];
};

const surahNames = json('src/locales/tr.json').surahNames;
const verses = new Map<string, any>(Object.values<any>(json('public/allVerses.json')).map(v => [`${v.surah_number}:${v.verse_number}`, v]));
const verse = (ref: string) => {
    const found = verses.get(ref), text = found?.translations[TRANSLATION], [surah, number] = ref.split(':');
    if (!text) throw new Error(`verse ${ref}`);
    const arabic = getSpacedArabicText({ arabicText: found.arabic_text, wordTranslations: found.word_translations });
    return [text, `${surahNames[surah]}, ${number}`, arabic, ref];
};

const special: Record<string, string> = {};
for (const { def, startDate } of specialDaysBetween(plus(FIRST, -5), plus(LAST, 1))) {
    const text = SPECIAL[def.id], days = FEAST_DAYS[def.id] ?? 1;
    for (let i = 0; text && i < days; i++) special[iso(plus(startDate, i))] = days > 1 ? `${text} ${i + 1}. gün` : text;
}
const hijri: Record<string, string> = {};
for (let d = FIRST; d <= LAST; d = plus(d, 1)) hijri[iso(d)] = diyanetHijriText(d);

process.stdout.write(JSON.stringify({
    hadiths: picks.hadiths.map(hadith), fridayHadiths: picks.fridayHadiths.map(hadith), ramadanHadiths: picks.ramadanHadiths.map(hadith),
    verses: picks.verses.map(verse), fridayVerses: picks.fridayVerses.map(verse),
    names, events, special, hijri,
}, null, 0) + '\n');
