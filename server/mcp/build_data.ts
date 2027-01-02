/** Gathers the MCP server's data; run by build_data.mjs. data.go reads what this writes. */
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AVAILABLE_RECITERS, DEFAULT_RECITER_ID } from '@/constants/reciters';
import { DHIKR_PRESETS, FREE_COUNTER_ID } from '@/data/dhikrPresets';
import { DIVINE_ATTRIBUTES } from '@/data/divineAttributes';
import { DUAS } from '@/data/duas';
import { DIVINE_NAMES } from '@/data/esmaulHusna';
import { MY_VERSES_PRESETS } from '@/data/myVersesPresets';
import { getPageForVerse } from '@/data/pageMapping';
import { DUA_PEOPLE, DUA_TOPICS, duaRange, QURAN_DUAS } from '@/data/quranDuas';
import { getSurahsList } from '@/data/quranData';
import { revelationOrderOf } from '@/data/revelationOrder';
import { SIYER_EVENTS, SIYER_PERIODS, tdvUrl } from '@/data/siyer';
import searchWords from '@/data/topicSearchWords.json';
import { UMRAH_DUAS } from '@/data/umrahDuas';
import { pointText, UMRAH_SCHOOLS, UMRAH_STEPS, UMRAH_TOPICS, UmrahGuidePoint } from '@/data/umrahGuide';
import { HADITH_SOURCE_NAME, Hadith, RawHadithIndex } from '@/services/hadith';
import { TAFSIR_SOURCES, TafsirBlock } from '@/services/tafsir';
import { TRANSLATION_PACKS } from '@/services/translationPacks';
import { getSpacedArabicText, getWordSegments, rootToSlug } from '@/utils/arabicText';
import { getVerseAudioUrl } from '@/utils/audioUrls';
import { BUNDLED_MONTH_STARTS, h2jd, SPECIAL_DAYS, specialDaysOfYear } from '@/utils/hijriCalendar';
import { foldForSearch } from '@/utils/searchFold';
import { withStandardStopSigns } from '@/utils/stopSigns';
import { toPassages } from '@/utils/tafsirPassages';
import { KEYWORD_MEALS } from '@/utils/topicSearch';
import { foldText } from '@/utils/verseSearch';
import { splitText } from './splitText';

/** Raised whenever data.go and this file stop understanding each other */
const FORMAT = 1;
const TAFSIR_PART_LENGTH = 12_000;
const HIJRI_YEARS = { from: 1, to: 1600 };
/** The other days' texts are notifications ("tarawih is tonight"), true on one evening only */
const DESCRIBED_DAYS = ['ashura', 'mawlid', 'arafah'];
const SPECIAL_DAY_YEARS = { from: 1400, to: 1500 };
const DEFAULT_TRANSLATIONS = { tr: 'Kur\'an Yolu (Diyanet İşleri)', en: 'Yusuf Ali (English)' };

type Language = 'tr' | 'en';
type Localized = Record<Language, string>;

interface SourceVerse {
    surah_number: number;
    verse_number: number;
    arabic_text: string;
    transliteration: string;
    word_translations: { arabic: string; turkish: string; root?: string }[];
    translations: Record<string, string>;
}

/** One dua, name, event... of the collections small enough to be kept in memory */
interface Entry {
    collection: string;
    id: string;
    /** What it can be listed by: a topic, a person, a period */
    groups: string[];
    title: Localized;
    text: Localized;
    /** Path on the site */
    path: string;
    /** Folded, to search in */
    search: Localized;
}

const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

/** Records one after another, with the place each starts in a second file (little-endian uint32, one more than records) */
class Pack {
    private readonly chunks: Buffer[] = [];
    private readonly offsets = [0];

    add(record: string): number {
        const chunk = Buffer.from(record, 'utf8');
        this.chunks.push(chunk);
        this.offsets.push(this.offsets[this.offsets.length - 1] + chunk.length);
        return this.offsets.length - 2;
    }

    write(folder: string, name: string) {
        if (this.offsets[this.offsets.length - 1] > 0xffffffff) throw new Error(`${name} is too big`);
        const index = Buffer.alloc(this.offsets.length * 4);
        this.offsets.forEach((offset, i) => index.writeUInt32LE(offset, i * 4));
        writeFileSync(join(folder, `${name}.pack`), Buffer.concat(this.chunks));
        writeFileSync(join(folder, `${name}.idx`), index);
    }
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ');
const isoDate = (d: Date) =>
    `${String(d.getFullYear()).padStart(4, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const buildData = ({ root, publicFolder, out }: { root: string; publicFolder: string; out: string }) => {
    const folder = `${out}.new`;
    rmSync(folder, { recursive: true, force: true });
    mkdirSync(folder, { recursive: true });
    const save = (name: string, value: unknown) => writeFileSync(join(folder, name), JSON.stringify(value));

    const locales = { tr: readJson(join(root, 'src/locales/tr.json')), en: readJson(join(root, 'src/locales/en.json')) };
    const LANGUAGES: Language[] = ['tr', 'en'];
    const both = (make: (language: Language) => string): Localized => ({ tr: make('tr'), en: make('en') });
    /** A text of the locale files; a missing one stops the build */
    const text = (language: Language, ...path: (string | number)[]): string => {
        const found = path.reduce((node: any, key) => node?.[key], locales[language]);
        if (typeof found !== 'string') throw new Error(`No ${path.join('.')} in ${language}.json`);
        return found;
    };
    const optionalText = (language: Language, ...path: string[]): string =>
        path.reduce((node: any, key) => node?.[key], locales[language]) ?? '';

    // ── The Quran ───────────────────────────────────────────────────────────

    const surahs = getSurahsList();
    const source = Object.values(readJson(join(publicFolder, 'allVerses.json')) as Record<string, SourceVerse>)
        .sort((a, b) => a.surah_number - b.surah_number || a.verse_number - b.verse_number);
    const expected = surahs.flatMap(s => Array.from({ length: s.verseCount }, (_, i) => `${s.number}:${i + 1}`));
    if (source.length !== expected.length || source.some((v, i) => `${v.surah_number}:${v.verse_number}` !== expected[i])) {
        throw new Error('allVerses.json does not hold every verse once');
    }
    const packs = TRANSLATION_PACKS.map(pack => ({ name: pack.name, texts: readJson(join(publicFolder, 'translations', pack.file)) }));
    const translations = [...new Set(source.flatMap(v => Object.keys(v.translations))), ...packs.map(pack => pack.name)];
    for (const name of [...Object.values(DEFAULT_TRANSLATIONS), ...KEYWORD_MEALS]) {
        if (!translations.includes(name)) throw new Error(`No translation ${name}`);
    }

    const versePack = new Pack();
    /** A line per verse: one record for each translation, then the transliteration and the Arabic */
    const foldedPack = new Pack();
    const roots = new Map<string, number[]>();
    const pages: number[] = [];
    const arabic: string[] = [];
    const translationsOf = (verse: SourceVerse) => translations.map(name =>
        verse.translations[name] ?? packs.find(pack => pack.name === name)?.texts[`${verse.surah_number}:${verse.verse_number}`] ?? '');
    const allTranslations = source.map(translationsOf);
    source.forEach((verse, row) => {
        const shown = {
            arabicText: withStandardStopSigns(verse.arabic_text),
            wordTranslations: verse.word_translations.map(w => ({ arabic: withStandardStopSigns(w.arabic), translation: w.turkish, root: w.root })),
        };
        const spaced = getSpacedArabicText(shown);
        if (spaced.replace(/\s/g, '') !== shown.arabicText.replace(/\s/g, '')) throw new Error(`Arabic text changed at ${expected[row]}`);
        arabic.push(spaced);
        const words = getWordSegments(shown).map(w => [w.arabic, w.translation, w.root ?? '']);
        versePack.add(JSON.stringify({ a: spaced, l: verse.transliteration, w: words, t: allTranslations[row] }));
        pages.push(getPageForVerse(verse.surah_number, verse.verse_number) ?? 0);
        for (const word of new Set(shown.wordTranslations.map(w => w.root).filter(Boolean) as string[])) {
            roots.set(word, [...(roots.get(word) ?? []), row]);
        }
    });
    translations.forEach((_, i) => foldedPack.add(allTranslations.map(texts => foldText(texts[i])).join('\n')));
    foldedPack.add(source.map(v => foldText(v.transliteration)).join('\n'));
    foldedPack.add(arabic.map(verse => foldForSearch(oneLine(verse), true).replace(/ة/g, 'ه')).join('\n'));
    versePack.write(folder, 'verses');
    foldedPack.write(folder, 'folded');

    const topicTags = readJson(join(root, 'src/data/topicTags.json')) as Record<string, string[]>;
    save('topics.json', {
        docs: source.map(v => KEYWORD_MEALS.map(meal => v.translations[meal]).filter(Boolean).join(' ')),
        tags: source.map(v => topicTags[v.surah_number]?.[v.verse_number - 1] ?? ''),
        ...searchWords,
    });

    // ── Tafsirs ─────────────────────────────────────────────────────────────

    const tafsirPack = new Pack();
    const tafsirs = TAFSIR_SOURCES.flatMap(({ id, editions, sourceUrl }) =>
        (Object.entries(editions) as [Language, string][]).map(([language, edition]) => {
            /** [surah, from, to, first record, records] */
            const passages: number[][] = [];
            for (const surah of surahs) {
                const blocks: TafsirBlock[] = readJson(join(publicFolder, 'tafsir-data', edition, `${surah.number}.json`));
                for (const passage of toPassages(blocks, surah.verseCount)) {
                    const parts = splitText(passage.text ?? '', TAFSIR_PART_LENGTH);
                    if (parts.join('') !== passage.text) throw new Error(`Tafsir cut wrongly: ${edition} ${surah.number}:${passage.from}`);
                    const first = parts.map(part => tafsirPack.add(part))[0];
                    passages.push([surah.number, passage.from, passage.to, first, parts.length]);
                }
            }
            return {
                id, language, sourceUrl: sourceUrl ?? '', passages,
                name: both(l => text(l, 'tafsir', 'sources', id, 'name')),
                description: both(l => text(l, 'tafsir', 'sources', id, 'description')),
                credit: both(l => text(l, 'tafsir', 'sources', id, 'credit')),
            };
        }));
    tafsirPack.write(folder, 'tafsir');

    // ── Hadiths ─────────────────────────────────────────────────────────────

    const hadiths = Object.fromEntries(LANGUAGES.map(language => {
        const from = join(publicFolder, 'hadith-data', language);
        const index: RawHadithIndex = readJson(join(from, 'index.json'));
        const pack = new Pack();
        const chunks = new Map<number, Hadith[]>();
        const search = index.hadiths.map(([id, title], position) => {
            const number = Math.floor(position / index.chunkSize);
            if (!chunks.has(number)) chunks.set(number, readJson(join(from, `${number}.json`)));
            const hadith = chunks.get(number)!.find(h => h.id === id);
            if (!hadith?.text || !hadith.attribution || !hadith.grade) throw new Error(`Hadith ${id} (${language}) is incomplete`);
            pack.add(JSON.stringify(hadith));
            return [title, hadith.text, hadith.arabic].map(part => foldText(oneLine(part))).join('\t');
        });
        pack.add(search.join('\n'));
        pack.write(folder, `hadiths-${language}`);
        return [language, {
            topics: index.topics,
            hadiths: index.hadiths,
            daily: (readJson(join(from, 'daily.json')) as { id: number }[]).map(h => h.id),
            credit: text(language, 'about', 'hadithCreditsText'),
        }];
    }));

    // ── Small collections ───────────────────────────────────────────────────

    const entries: Entry[] = [];
    const surahName = (language: Language, number: number) => text(language, 'surahNames', String(number));
    const verseRef = (language: Language, surah: number, from: number, to = from) =>
        `${surahName(language, surah)} ${surah}:${from}${to > from ? `-${to}` : ''}`;
    const rowOf = (surah: number, verse: number) => expected.indexOf(`${surah}:${verse}`);
    const lines = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join('\n');
    const blocks = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join('\n\n');
    const add = (entry: Omit<Entry, 'search'>) =>
        entries.push({ ...entry, search: both(l => foldText(oneLine(`${entry.title[l]} ${entry.text[l]}`))) });
    const verseBlock = (language: Language, surah: number, verse: number) => {
        const name = DEFAULT_TRANSLATIONS[language];
        const row = rowOf(surah, verse);
        return lines(`[${surah}:${verse}] ${arabic[row]}`, `${name}: ${allTranslations[row][translations.indexOf(name)]}`);
    };

    for (const dua of DUAS) {
        const sections = dua.sections ?? [];
        add({
            collection: 'duas', id: dua.id, groups: [], path: `/duas/${dua.id}`,
            title: both(l => text(l, 'duas', 'items', dua.id, 'title')),
            text: both(l => blocks(
                text(l, 'duas', 'items', dua.id, 'description'),
                ...dua.parts.map((part, i) => {
                    const section = sections.find(s => s.from === i);
                    return lines(
                        section && `## ${text(l, 'duas', 'items', dua.id, 'sections', section.id)}`,
                        part.arabic, part.transliteration, text(l, 'duas', 'items', dua.id, 'parts', i),
                    );
                }),
                dua.audio && `${l === 'tr' ? 'Ses' : 'Audio'}: ${dua.audio.url}${dua.audio.reciter ? ` (${dua.audio.reciter})` : ''}`,
            )),
        });
    }
    for (const dua of QURAN_DUAS) {
        const { surah, from, to } = duaRange(dua);
        add({
            collection: 'quran_duas', id: dua.id, groups: [dua.who, ...dua.topics], path: `/quran-duas/${dua.id}`,
            title: both(l => `${verseRef(l, surah, from, to)} (${text(l, 'quranDuas', 'people', dua.who)})`),
            text: both(l => blocks(
                text(l, 'quranDuas', 'items', dua.id),
                ...Array.from({ length: to - from + 1 }, (_, i) => verseBlock(l, surah, from + i)),
            )),
        });
    }
    const umrahDuas = UMRAH_DUAS.flatMap(stage => stage.duas);
    const umrahDuaText = (language: Language, id: string) => {
        const dua = umrahDuas.find(d => d.id === id);
        if (!dua) throw new Error(`No umrah dua ${id}`);
        return lines(dua.arabic, dua.transliteration, text(language, 'umrahDuasScreen', 'duas', id, 'meaning'));
    };
    for (const stage of UMRAH_DUAS) {
        for (const dua of stage.duas) {
            add({
                collection: 'umrah_duas', id: dua.id, groups: [stage.id], path: '/umrah-duas',
                title: both(l => text(l, 'umrahDuasScreen', 'duas', dua.id, 'title')),
                text: both(l => umrahDuaText(l, dua.id)),
            });
        }
    }
    const school = (language: Language, id: string) => text(language, 'umrahGuideScreen', 'schools', id);
    const guidePoint = (language: Language, point: UmrahGuidePoint) => {
        const differs = UMRAH_SCHOOLS.some(s => point[s]);
        const body = differs
            ? UMRAH_SCHOOLS.map(s => `${school(language, s)}: ${pointText(point, s)}`).join('\n  ')
            : point.text ?? '';
        return `- ${point.title ? `${point.title}: ` : ''}${body}`;
    };
    const guide = (kind: 'steps' | 'topics', id: string, duaIds: string[]) => add({
        collection: 'umrah_guide', id, groups: [kind], path: '/umrah-guide',
        title: both(l => text(l, 'umrahGuideScreen', kind, id, 'title')),
        text: both(l => {
            const part = locales[l].umrahGuideScreen[kind][id];
            return blocks(
                part.ruling && UMRAH_SCHOOLS.map(s => `${school(l, s)}: ${part.ruling[s]}`).join(' · '),
                (part.points as UmrahGuidePoint[]).map(point => guidePoint(l, point)).join('\n'),
                ...duaIds.map(dua => lines(`### ${text(l, 'umrahDuasScreen', 'duas', dua, 'title')}`, umrahDuaText(l, dua))),
            );
        }),
    });
    UMRAH_STEPS.forEach(step => guide('steps', step.id, step.duaIds));
    UMRAH_TOPICS.forEach(topic => guide('topics', topic.id, []));

    for (const preset of DHIKR_PRESETS) {
        if (preset.id === FREE_COUNTER_ID) continue;
        add({
            collection: 'dhikr', id: preset.id, groups: [], path: '/zikirmatik',
            title: both(l => `${text(l, 'zikirmatik', 'presets', preset.id, 'name')}${preset.steps.length === 1 ? ` (${preset.steps[0].count}×)` : ''}`),
            text: both(l => blocks(
                text(l, 'zikirmatik', 'presets', preset.id, 'description'),
                ...preset.steps.map((step, i) => lines(
                    `${i + 1}.${step.count && step.count > 1 ? ` (${step.count}×)` : ''}`,
                    step.arabic, step.transliteration,
                    optionalText(l, 'zikirmatik', 'texts', step.id, 'meaning'),
                    optionalText(l, 'zikirmatik', 'texts', step.id, 'note'),
                    step.last && `${l === 'tr' ? 'Son tekrarda' : 'On the last repetition'}: ${lines(step.last.arabic, step.last.transliteration)}`,
                    step.verse && verseBlock(l, step.verse.surah, step.verse.verseIndex + 1),
                )),
            )),
        });
    }
    for (const { number, arabic: name } of DIVINE_NAMES) {
        add({
            collection: 'names', id: String(number), groups: [], path: '/esmaul-husna',
            title: both(l => text(l, 'esmaulHusna', 'names', number, 'name')),
            text: both(l => lines(name, text(l, 'esmaulHusna', 'names', number, 'meaning'))),
        });
    }
    for (const { id, group, arabic: name, verse } of DIVINE_ATTRIBUTES) {
        add({
            collection: 'attributes', id, groups: [group], path: '/esmaul-husna',
            title: both(l => `${text(l, 'esmaulHusna', 'attributes', 'items', id, 'name')} (${text(l, 'esmaulHusna', 'attributes', 'groups', group, 'title')})`),
            text: both(l => lines(name, text(l, 'esmaulHusna', 'attributes', 'items', id, 'meaning'), verseBlock(l, verse.surah, verse.verse))),
        });
    }
    for (const event of SIYER_EVENTS) {
        const hijri = (l: Language) => {
            if (!event.hijriYear && !event.hijriMonth) return '';
            const month = event.hijriMonth ? locales[l].hijriCalendar.months[event.hijriMonth - 1] : '';
            return [event.hijriDay, month, event.hijriYear].filter(Boolean).join(' ') + (l === 'tr' ? ' (hicri)' : ' AH');
        };
        add({
            collection: 'siyer', id: event.id, groups: [event.period], path: '/siyer',
            title: both(l => `${event.title[l]}${event.year ? ` (${event.approx ? (l === 'tr' ? 'yaklaşık ' : 'c. ') : ''}${event.year})` : ''}`),
            text: both(l => blocks(
                [event.place[l], hijri(l)].filter(Boolean).join(' · '),
                event.body[l],
                event.verses && `${l === 'tr' ? 'İlgili ayetler' : 'Related verses'}: ${event.verses.map(v => verseRef(l, v.surah, v.verse, v.to)).join(', ')}`,
                `${text(l, 'siyer', 'source')}: ${tdvUrl(event)}`,
            )),
        });
    }
    const named = (ids: readonly string[], ...path: string[]) => Object.fromEntries(ids.map(id => [id, both(l => text(l, ...path, id))]));
    save('entries.json', {
        entries,
        groups: {
            quran_duas: { ...named(DUA_PEOPLE, 'quranDuas', 'people'), ...named(DUA_TOPICS, 'quranDuas', 'topics') },
            umrah_duas: named(UMRAH_DUAS.map(stage => stage.id), 'umrahDuasScreen', 'stages'),
            siyer: named(SIYER_PERIODS, 'siyer', 'periods'),
        },
        credits: {
            umrah_duas: both(l => text(l, 'umrahDuasScreen', 'source')),
            umrah_guide: both(l => text(l, 'umrahGuideScreen', 'source')),
            attributes: both(l => text(l, 'esmaulHusna', 'attributesSource')),
        },
    });

    // ── Calendar ────────────────────────────────────────────────────────────

    const JD_OF_1970 = 2440587.5;
    const monthStarts: number[] = [];
    for (let year = HIJRI_YEARS.from; year <= HIJRI_YEARS.to; year++) {
        for (let month = 1; month <= 12; month++) monthStarts.push(Math.round(h2jd(year, month, 1) - JD_OF_1970));
    }
    const known = Object.values(BUNDLED_MONTH_STARTS).sort();
    // A month has at least 29 days, so that much of the last one is known too
    const lastKnown = new Date(known[known.length - 1]);
    lastKnown.setDate(lastKnown.getDate() + 28);
    save('calendar.json', {
        firstYear: HIJRI_YEARS.from,
        /** Days since 1970 of each month's first day */
        monthStarts,
        /** Between these days the month starts are Diyanet's own; elsewhere they are calculated */
        knownFrom: known[0],
        knownTo: isoDate(lastKnown),
        months: { tr: locales.tr.hijriCalendar.months, en: locales.en.hijriCalendar.months },
        specialDays: Object.fromEntries(SPECIAL_DAYS.map(({ id, ar, night }) => [id, {
            arabic: ar, night,
            name: both(l => text(l, 'specialDays', 'names', id)),
            text: both(l => optionalText(l, 'threeMonths', 'about', id) || (DESCRIBED_DAYS.includes(id) ? text(l, 'specialDays', 'texts', id) : '')),
        }])),
        days: Array.from({ length: SPECIAL_DAY_YEARS.to - SPECIAL_DAY_YEARS.from + 1 }, (_, i) => SPECIAL_DAY_YEARS.from + i)
            .flatMap(hijriYear => specialDaysOfYear(hijriYear).map(d => ({
                id: d.def.id, hijri: [hijriYear, d.month, d.day], date: isoDate(d.date), starts: isoDate(d.startDate),
            }))),
    });

    // ── The rest ────────────────────────────────────────────────────────────

    const reciterUrl = (folderName: string) => getVerseAudioUrl(1, 1, folderName).replace(/001001\.mp3$/, '');
    save('index.json', {
        format: FORMAT,
        surahs: surahs.map(s => ({
            number: s.number, arabic: s.arabicName, verses: s.verseCount, place: s.revelationPlace, revealed: revelationOrderOf(s.number),
            name: both(l => surahName(l, s.number)), turkish: s.name,
        })),
        passages: MY_VERSES_PRESETS.map(({ id, surah, from, to }) => ({ name: text('tr', 'myVerses', 'presets', id), surah, from, to })),
        pages,
        translations,
        defaultTranslations: DEFAULT_TRANSLATIONS,
        roots: Object.fromEntries([...roots].map(([letters, rows]) => [letters, { slug: rootToSlug(letters), rows }])),
        tafsirs,
        hadithSource: HADITH_SOURCE_NAME,
        hadiths,
        reciters: AVAILABLE_RECITERS.map(r => ({ id: r.id, name: r.name, url: reciterUrl(r.folder), surahUrl: r.surahAudio?.baseUrl ?? '' })),
        defaultReciter: DEFAULT_RECITER_ID,
        places: readJson(join(root, 'src/data/locations.json')),
    });

    // The running server keeps the files it has open; a restart reads the new folder
    rmSync(out, { recursive: true, force: true });
    renameSync(folder, out);
    console.log(`${source.length} verses, ${translations.length} translations, ${tafsirs.length} tafsirs, ${entries.length} other texts → ${out}`);
};
