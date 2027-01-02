#!/usr/bin/env node
// Counts the app's calculated prayer times (src/utils/prayerCalc.ts) against published timetables.
//
//   node scripts/check_prayer_calc.mjs turkiye FOLDER    every place of locations.json; FOLDER/ezan2025, ezan2026... hold Diyanet's tables
//   node scripts/check_prayer_calc.mjs abroad [CITIES]   Diyanet abroad with the coordinates found from its tables; with GeoNames' cities1000.txt also with those
//   node scripts/check_prayer_calc.mjs methods           the other methods against the timetables of builds/vakit-yontemleri
//   node scripts/check_prayer_calc.mjs speed
//
// The research data is not in git; BUILDS=/path/to/builds points to it from another checkout.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const BUILDS = process.env.BUILDS ?? join(ROOT, 'builds');
const NAMES = ['imsak', 'gunes', 'ogle', 'ikindi', 'aksam', 'yatsi'];
const COLUMNS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
const WORKERS = 3;
const readJson = path => JSON.parse(readFileSync(path, 'utf8'));
const dateOf = text => { const [year, month, day] = text.split('-').map(Number); return { year, month, day }; };
const minutesOf = text => { const [h, m] = text.split(':').map(Number); return h * 60 + m; };
const clockOf = (instant, offset) => (instant === null ? null : (((instant / 60000 + offset) % 1440) + 1440) % 1440);
/** Difference of two clock times, across midnight too */
const apart = (a, b) => ((((a - b + 720) % 1440) + 1440) % 1440) - 720;

function bundle() {
    const folder = mkdtempSync(join(tmpdir(), 'prayer-calc-'));
    const output = join(folder, 'calc.mjs');
    const source = ['@/utils/prayerCalc', '@/utils/timeZones', '@/data/prayerMethods'].map(name => `export * from '${name}';`).join('');
    const esbuild = createRequire(import.meta.url).resolve('esbuild/bin/esbuild');
    execFileSync(esbuild, ['--bundle', '--format=esm', `--outfile=${output}`, '--log-level=error', `--alias:@=${join(ROOT, 'src')}`],
        { input: source, cwd: ROOT, stdio: ['pipe', 'inherit', 'inherit'] });
    return { folder, output };
}

const tally = () => ({ equal: 0, one: 0, more: 0, missing: 0 });
const count = (into, difference) => {
    if (difference === null) into.missing++;
    else if (difference === 0) into.equal++;
    else if (Math.abs(difference) === 1) into.one++;
    else into.more++;
};
const add = (into, from) => { for (const key of Object.keys(into)) into[key] += from[key]; };
const line = ({ equal, one, more, missing }) => {
    const all = equal + one + more;
    return `${equal} equal (${((100 * equal) / all).toFixed(2)} %), ${one} one minute off, ${more} more${missing ? `, ${missing} without a time of ours` : ''}`;
};

// ── One unit of work each, run in the workers ────────────────────────────────

const jobs = {
    turkiye: (calc, { place, files }) => {
        const result = { ...tally(), wrong: [] };
        for (const file of files) {
            for (const row of readJson(file.path)) {
                const date = new Date(Date.UTC(file.year, 0, row.date_index));
                const day = { year: file.year, month: date.getUTCMonth() + 1, day: date.getUTCDate() };
                const times = calc.calcPrayerTimes(place, day, 'diyanet');
                for (const name of NAMES) {
                    const ours = times[name] === null ? null : calc.zoneClock(place.zone, times[name]);
                    count(result, ours === null ? null : apart(minutesOf(ours), minutesOf(row[name])));
                    if (ours !== row[name]) result.wrong.push(`${file.path} ${row.miladi} ${name} ${row[name]} ${ours}`);
                }
            }
        }
        return result;
    },
    abroad: (calc, { name, place, rows, full }) => {
        const result = { name, ...tally(), largest: 0, wrong: [], cut: 0, perName: Object.fromEntries(NAMES.map(prayer => [prayer, tally()])) };
        for (const [text, row] of rows) {
            // Older tables come with the clock they were saved with
            const saved = row.length === 7 ? row[0] : null;
            const day = dateOf(text);
            const times = calc.calcPrayerTimes(place, day, 'diyanet');
            (saved === null ? row : row.slice(1)).forEach((wanted, i) => {
                // Past midnight the page cuts 1.00:05 to 1.00:
                if (!/^\d\d:\d\d$/.test(wanted)) { result.cut++; return; }
                const instant = times[NAMES[i]];
                // The tables print 00:00 where the south has no imsak or yatsı
                if (instant === null) { count(result, wanted === '00:00' ? 0 : null); return; }
                const noon = Date.UTC(day.year, day.month - 1, day.day, 12);
                const difference = apart(clockOf(instant, saved ?? calc.zoneOffset(place.zone, noon)), minutesOf(wanted));
                count(result, difference);
                count(result.perName[NAMES[i]], difference);
                result.largest = Math.max(result.largest, Math.abs(difference));
                if (difference && full) result.wrong.push(`${name} ${text} ${NAMES[i]} ${wanted} (${difference > 0 ? '+' : ''}${difference})`);
            });
        }
        return result;
    },
    methods: (calc, { method, label, place, file, year, evidence }) => {
        const result = { method, label, evidence, ...tally(), largest: 0, perName: Object.fromEntries(NAMES.map(name => [name, tally()])) };
        const [header, ...lines] = readFileSync(file, 'utf8').trim().split(/\r?\n/).map(text => text.split(','));
        for (const cells of lines) {
            const day = dateOf(cells[0]);
            const times = calc.calcPrayerTimes(place, { ...day, year: year ?? day.year }, method);
            COLUMNS.forEach((column, i) => {
                const wanted = cells[header.indexOf(column)]?.trim();
                if (!wanted || header.indexOf(column) < 0) return;
                const instant = times[NAMES[i]];
                const difference = instant === null ? null : apart(clockOf(instant, calc.zoneOffset(place.zone, instant)), minutesOf(wanted));
                count(result, difference);
                count(result.perName[NAMES[i]], difference);
                result.largest = Math.max(result.largest, Math.abs(difference ?? 0));
            });
        }
        return result;
    },
};

async function run(kind, tasks, calcPath) {
    const results = [];
    await Promise.all(Array.from({ length: WORKERS }, (_, w) => new Promise((resolve, reject) => {
        const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { kind, calcPath, tasks: tasks.filter((_task, i) => i % WORKERS === w) } });
        worker.on('message', message => results.push(...message));
        worker.on('error', reject);
        worker.on('exit', resolve);
    })));
    return results;
}

// ── What to compare ──────────────────────────────────────────────────────────

async function turkiye(calcPath, folder) {
    const years = [2025, 2026, 2027].filter(year => existsSync(join(folder, `ezan${year}`)));
    if (!years.length) throw new Error(`No ezan<year> folders in ${folder}`);
    const tasks = readJson(join(ROOT, 'src/data/locations.json')).map(({ lat, lng, height, fileName }) => ({
        place: { lat, lng, height, country: 'TR', zone: 'Europe/Istanbul' },
        files: years.map(year => ({ year, path: join(folder, `ezan${year}`, fileName) })).filter(({ path }) => existsSync(path)),
    }));
    const total = tally();
    const results = await run('turkiye', tasks, calcPath);
    results.forEach(result => add(total, result));
    console.log(`Türkiye ${years.join(', ')}: ${tasks.length} places, ${total.equal + total.one + total.more} times: ${line(total)}`);
    results.flatMap(result => result.wrong).slice(0, 10).forEach(text => console.log('  ', text));
}

const fold = name => name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/ø/g, 'o').replace(/ı/g, 'i').replace(/ß/g, 'ss').replace(/[^a-z]/g, '');
const kilometres = (a, b) => Math.hypot((a.lat - b.lat) * 111.2, (((a.lng - b.lng + 540) % 360) - 180) * 111.2 * Math.cos((a.lat * Math.PI) / 180));

/** The town GeoNames has under this name (the one nearest to the coordinates), or else the nearest town */
function geoPlace(name, place, cities) {
    const near = cities.filter(city => city.country === place.country && kilometres(city, place) < 60)
        .sort((a, b) => kilometres(a, place) - kilometres(b, place));
    const wanted = fold(name.replace(/^\d+_/, ''));
    return near.find(city => city.names.has(wanted)) ?? (near[0] && { ...near[0], nearest: true });
}

async function abroad(calcPath, citiesPath) {
    const places = readJson(join(BUILDS, 'diyanet-hesabi/model.json')).abroad;
    const now = Object.entries(readJson(join(BUILDS, 'diyanet-hesabi/abroad-2027.json')));
    const older = readJson(join(BUILDS, 'diyanet-hesabi/abroad-older.json'));
    // Some places have Diyanet's Turkish country name there; the zone tells the country
    const countryOf = new Map(readFileSync('/usr/share/zoneinfo/zone.tab', 'utf8').split('\n').filter(text => text && text[0] !== '#')
        .map(text => text.split('\t')).map(([country, , zone]) => [zone, country]));
    for (const place of Object.values(places)) if (place.country.length !== 2) place.country = countryOf.get(place.zone);
    const placeOf = name => ({ lat: places[name].at[0], lng: places[name].at[1], height: null, country: places[name].country, zone: places[name].zone });
    const report = (title, results) => {
        const total = { ...tally(), cut: 0 };
        results.forEach(result => add(total, result));
        console.log(`${title}: ${results.length} places, ${total.equal + total.one + total.more + total.missing} times: ${line(total)}; ${total.cut} unreadable`);
    };
    const fitted = await run('abroad', now.map(([name, rows]) => ({ name, place: placeOf(name), rows: Object.entries(rows), full: true })), calcPath);
    report('Diyanet abroad 2027, its own coordinates', fitted);
    fitted.flatMap(result => result.wrong).slice(0, 10).forEach(text => console.log('  ', text));
    const before = await run('abroad', Object.entries(older).map(([name, rows]) => ({ name, place: placeOf(name), rows: Object.entries(rows), full: true })), calcPath);
    report('Diyanet abroad 2021-2026, its own coordinates', before);
    if (!citiesPath) return;

    const cities = readFileSync(citiesPath, 'utf8').trim().split('\n').map(text => text.split('\t')).map(cells => ({
        names: new Set([cells[1], cells[2], ...cells[3].split(',')].map(fold)), lat: Number(cells[4]), lng: Number(cells[5]), country: cells[8], zone: cells[17],
    }));
    const tasks = [];
    const skipped = [];
    const byNearest = [];
    for (const [name, rows] of now) {
        if (places[name].country === 'TR') continue;
        const place = placeOf(name);
        const city = geoPlace(name, place, cities);
        if (!city) { skipped.push(name); continue; }
        if (city.nearest) byNearest.push(name);
        tasks.push({ name, place: { ...place, lat: city.lat, lng: city.lng }, away: kilometres(city, place), rows: Object.entries(rows) });
    }
    const ordinary = await run('abroad', tasks, calcPath);
    report('Diyanet abroad 2027, GeoNames coordinates', ordinary);
    for (const name of NAMES) {
        const total = tally();
        ordinary.forEach(result => add(total, result.perName[name]));
        console.log(`   ${name}: ${line(total)}`);
    }
    for (const [title, wanted] of [['south of 44.385', lat => lat <= 44.385], ['44.385 to 60', lat => lat > 44.385 && lat <= 60], ['north of 60', lat => lat > 60]]) {
        report(`   ${title}`, ordinary.filter(result => wanted(places[result.name].at[0])));
    }
    console.log(`   not in GeoNames under that name, nearest town used: ${byNearest.join(', ') || 'none'}; no town near: ${skipped.join(', ') || 'none'}`);
    ordinary.sort((a, b) => b.largest - a.largest || b.more - a.more).slice(0, 15).forEach(result => {
        const task = tasks.find(({ name }) => name === result.name);
        console.log(`   ${result.name}: up to ${result.largest} min, ${line(result)}; ${task.away.toFixed(1)} km from Diyanet's point`);
    });
}

const at = (lat, lng, zone, country, height = null) => ({ lat, lng, zone, country, height });
/** method, label, place, file of builds/vakit-yontemleri, whether it is the authority's own table or another user's; the year of a yearless table */
const TIMETABLES = [
    ['turkiyeTakvimi', 'Istanbul', at(41, 29, 'Europe/Istanbul', 'TR'), 'schools/turkiye-takvimi-ist.csv', 'authority'],
    ['turkiyeTakvimi', 'Van', at(38.5, 43 + 23 / 60, 'Europe/Istanbul', 'TR'), 'schools/turkiye-takvimi-van.csv', 'authority'],
    ['turkiyeTakvimi', 'Erzurum', at(39 + 55 / 60, 41 + 16 / 60, 'Europe/Istanbul', 'TR'), 'schools/turkiye-takvimi-erz.csv', 'authority'],
    ['turkiyeTakvimi', 'Ankara', at(39 + 56 / 60, 32 + 51 / 60, 'Europe/Istanbul', 'TR'), 'schools/turkiye-takvimi-ank.csv', 'authority'],
    ['turkiyeTakvimi', 'İzmir', at(38 + 25 / 60, 27 + 8 / 60, 'Europe/Istanbul', 'TR'), 'check0/tt_izmir.csv', 'authority'],
    ['turkiyeTakvimi', 'Antalya', at(36 + 53 / 60, 30.7, 'Europe/Istanbul', 'TR'), 'check0/tt_antalya.csv', 'authority'],
    ['ummAlQura', 'Makkah', at(21.4225, 39.8262, 'Asia/Riyadh'), 'arab/sa_makkah_ummalqura_api_2026.csv', 'authority'],
    ['ummAlQura', 'Riyadh', at(24.67, 46.69, 'Asia/Riyadh'), 'arab/sa_riyadh_ummalqura_api_2026.csv', 'authority'],
    ['ummAlQura', 'Abha', at(18.21639, 42.50528, 'Asia/Riyadh'), 'check0/sa_abha.csv', 'authority'],
    ['ummAlQura', 'Tabuk', at(28.3998, 36.57151, 'Asia/Riyadh'), 'check0/sa_tabuk.csv', 'authority'],
    // The service was asked for winter time all year
    ['ummAlQura', 'London', at(51.5074, -0.1278, 'Atlantic/Reykjavik'), 'arab/test_london_ummalqura_api_2026.csv', 'authority'],
    ['egypt', 'Cairo', at(30.0444, 31.2357, 'Africa/Cairo'), 'arab/eg_cairo_esa_2027.csv', 'authority'],
    ['egypt', 'Aswan', at(24.0889, 32.8998, 'Africa/Cairo'), 'arab/eg_aswan_esa_2027.csv', 'authority'],
    ['egypt', 'Alexandria', at(31.20176, 29.91582, 'Africa/Cairo'), 'arab/eg_alexandria_esa_2027.csv', 'authority'],
    ['egypt', 'Asyut', at(27.18096, 31.18368, 'Africa/Cairo'), 'check0/eg/asyut.csv', 'authority'],
    ['karachi', 'Karachi, scanned table', at(24.8607, 67.0011, 'Asia/Karachi'), 'check1/pk_karachi_naqsha.csv', 'authority'],
    ['karachi', 'Karachi, website', at(24.8607, 67.0011, 'Asia/Karachi'), 'check1/pk_banuri_karachi.csv', 'authority'],
    ['karachi', 'Lahore, website', at(31.558, 74.35071, 'Asia/Karachi'), 'check1/pk_banuri_lahore.csv', 'authority'],
    ['mwl', 'Seoul', at(37.6, 127, 'Asia/Seoul'), 'southeast/kr_seoul_2027.csv', 'user'],
    ['mwl', 'Nagoya', at(35.15, 136.9, 'Asia/Tokyo'), 'southeast/jp_nagoya_perpetual.csv', 'user'],
    ['mwl', 'Cape Town', at(-33.9249, 18.4241, 'Africa/Johannesburg'), 'africa/southafrica_mjc_capetown_2027-01.csv', 'user'],
    ['mwl', 'Dublin (own rule in summer)', at(53.3045, -6.2339, 'Europe/Dublin'), 'west/ie-icci-dublin-2027.csv', 'user'],
    ['isna', 'ADAMS, Virginia', at(39.006, -77.39, 'America/New_York'), 'west/us-adams-virginia-2026.csv', 'user'],
    ['isna', 'MCA, Santa Clara', at(37.377, -121.96, 'America/Los_Angeles'), 'west/us-mca-santaclara-2027.csv', 'user'],
    // Iran had summer time then (+4:30), before the time zone table begins
    ['tehran', 'Ramadan 2019', at(35.6892, 51.389, 'Asia/Kabul'), 'asia/ir_tehran_ramadan1398.csv', 'authority'],
    ['tehran', 'Ramadan 2025', at(35.6892, 51.389, 'Asia/Tehran'), 'asia/ir_tehran_ramadan1403.csv', 'authority'],
    ['najaf', 'Baghdad, five Ramadans', at(33.3152, 44.3661, 'Asia/Baghdad'), 'arab/iq_baghdad_sistani_ramadan_2014_2026.csv', 'authority'],
    ['najaf', 'Najaf, Ramadan 2026', at(32, 44.335, 'Asia/Baghdad'), 'arab/iq_najaf_sistani_ramadan_2026.csv', 'authority'],
    ['najaf', 'Basra, Ramadan 2026', at(30.50852, 47.7804, 'Asia/Baghdad'), 'check0/iq_basra_sis.csv', 'authority'],
    ['najaf', 'Mosul, Ramadan 2026', at(36.335, 43.11889, 'Asia/Baghdad'), 'check0/iq_mosul_sis.csv', 'authority'],
    ['kemenag', 'Jakarta', at(-6.175, 106.827, 'Asia/Jakarta', 'ID', 16), 'southeast/id_jakarta_2026.csv', 'authority'],
    ['kemenag', 'Bandung', at(-6.9147, 107.6098, 'Asia/Jakarta', 'ID', 714), 'southeast/id_bandung_2026.csv', 'authority'],
    ['kemenag', 'Kupang', at(-10.1583, 123.5833, 'Asia/Makassar', 'ID', 94), 'southeast/id_kupang_2026.csv', 'authority'],
    ['kemenag', 'Makassar', at(-5.14861, 119.43194, 'Asia/Makassar', 'ID', 6), 'check1/id_makassar.csv', 'authority'],
    ['kemenag', 'Medan', at(3.58333, 98.66667, 'Asia/Jakarta', 'ID', 26), 'check1/id_medan.csv', 'authority'],
    // Without Kelantan, which has margins of its own
    ['jakim', 'Kuala Lumpur', at(3.139, 101.687, 'Asia/Kuala_Lumpur'), 'southeast/my_wly01.csv', 'authority'],
    ['jakim', 'Alor Setar', at(6.12, 100.37, 'Asia/Kuala_Lumpur'), 'southeast/my_kdh01.csv', 'authority'],
    ['jakim', 'Johor Bahru', at(1.49, 103.74, 'Asia/Kuala_Lumpur'), 'southeast/my_jhr02.csv', 'authority'],
    ['jakim', 'Perlis', at(6.45, 100.2, 'Asia/Kuala_Lumpur'), 'southeast/my_pls01.csv', 'authority'],
    ['jakim', 'Penang', at(5.4, 100.25, 'Asia/Kuala_Lumpur'), 'southeast/my_png01.csv', 'authority'],
    ['jakim', 'Kota Kinabalu', at(5.98, 116.07, 'Asia/Kuching'), 'southeast/my_sbh07.csv', 'authority'],
    ['morocco', 'Rabat', at(34.0209, -6.8416, 'Atlantic/Reykjavik', 'MA', 46), 'africa/morocco_habous_1.csv', 'authority'],
    ['morocco', 'Rabat 2021', at(34.0209, -6.8416, 'Atlantic/Reykjavik', 'MA', 46), 'africa/morocco_habous_rabat_2021_mirror_utc.csv', 'authority'],
    ['morocco', 'Tangier', at(35.7595, -5.834, 'Atlantic/Reykjavik', 'MA', 20), 'africa/morocco_habous_14.csv', 'authority'],
    ['morocco', 'Oujda', at(34.6814, -1.9086, 'Atlantic/Reykjavik', 'MA', 549), 'africa/morocco_habous_31.csv', 'authority'],
    ['morocco', 'Casablanca', at(33.5731, -7.5898, 'Atlantic/Reykjavik', 'MA', 27), 'africa/morocco_habous_58.csv', 'authority'],
    ['morocco', 'Fes', at(34.03313, -5.00028, 'Atlantic/Reykjavik', 'MA', 406), 'check0/morocco_habous_81.csv', 'authority'],
    ['morocco', 'Marrakesh', at(31.6295, -7.9811, 'Atlantic/Reykjavik', 'MA', 457), 'africa/morocco_habous_104.csv', 'authority'],
    ['morocco', 'Agadir', at(30.42018, -9.59815, 'Atlantic/Reykjavik', 'MA', 31), 'check0/morocco_habous_117.csv', 'authority'],
    ['morocco', 'Midelt', at(32.6852, -4.7451, 'Atlantic/Reykjavik', 'MA', 1462), 'africa/morocco_habous_136.csv', 'authority'],
    ['morocco', 'Ouarzazate', at(30.91894, -6.89341, 'Atlantic/Reykjavik', 'MA', 1113), 'check0/morocco_habous_138.csv', 'authority'],
    ['morocco', 'Dakhla', at(23.6848, -15.958, 'Atlantic/Reykjavik', 'EH', 6), 'africa/morocco_habous_165.csv', 'authority'],
];

async function methods(calcPath, folder = join(BUILDS, 'vakit-yontemleri')) {
    const tasks = TIMETABLES.map(([method, label, place, file, evidence]) => ({ method, label, place, evidence, file: join(folder, file) }));
    const results = await run('methods', tasks, calcPath);
    const order = tasks.map(({ label }) => label);
    for (const method of new Set(tasks.map(task => task.method))) {
        const mine = results.filter(result => result.method === method).sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label));
        const total = tally();
        mine.forEach(result => add(total, result));
        console.log(`\n${method}: ${line(total)}`);
        for (const result of mine) {
            const shares = NAMES.map(name => {
                const { equal, one, more } = result.perName[name];
                return equal + one + more ? `${name} ${equal}/${one}/${more}` : `${name} -`;
            });
            console.log(`   ${result.label} (${result.evidence}), up to ${result.largest} min: ${shares.join('  ')}`);
        }
    }
}

async function speed(calcPath) {
    const calc = await import(calcPath);
    const places = { Istanbul: { lat: 41.0136, lng: 28.955, country: 'TR', zone: 'Europe/Istanbul' }, Oslo: { lat: 59.91, lng: 10.75, country: 'NO', zone: 'Europe/Oslo' } };
    for (const [label, place] of Object.entries(places)) {
        for (const method of calc.PRAYER_METHOD_IDS) {
            const times = [];
            for (let round = 0; round < 5; round++) {
                // Another longitude every round, so that no kept year is used
                const moved = { ...place, lng: place.lng + round / 1000 };
                const start = performance.now();
                for (let i = 0; i < 365; i++) calc.calcPrayerTimes(moved, calc.shiftDay({ year: 2027, month: 1, day: 1 }, i), method);
                times.push(performance.now() - start);
            }
            console.log(`${label} ${method}: a year in ${times.sort((a, b) => a - b)[2].toFixed(1)} ms`);
        }
    }
}

if (isMainThread) {
    const [mode, argument] = process.argv.slice(2);
    const modes = { turkiye, abroad, methods, speed };
    if (!modes[mode] || (mode === 'turkiye' && !argument)) {
        console.error('Usage: check_prayer_calc.mjs turkiye FOLDER | abroad [cities1000.txt] | methods | speed');
        process.exit(2);
    }
    const { folder, output } = bundle();
    try {
        await modes[mode](output, argument);
    } finally {
        rmSync(folder, { recursive: true });
    }
} else {
    const { kind, calcPath, tasks } = workerData;
    const calc = await import(calcPath);
    parentPort.postMessage(tasks.map(task => jobs[kind](calc, task)));
}
