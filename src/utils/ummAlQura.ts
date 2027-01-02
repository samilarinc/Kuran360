import { CalendarDay, dayStart } from '@/utils/solar';

/**
 * Ramadan in the Umm al-Qura calendar, which decides when its isha is 120 minutes after maghrib; it can begin a day
 * before or after Diyanet's. First day / number of days, from the calendar's table in ICU (islamic-umalqura).
 */
const RAMADANS = [
    '2021-04-13/30', '2022-04-02/30', '2023-03-23/29', '2024-03-11/30', '2025-03-01/29', '2026-02-18/30',
    '2027-02-08/29', '2028-01-28/29', '2029-01-16/29', '2030-01-05/30', '2030-12-26/29', '2031-12-16/29',
    '2032-12-04/30', '2033-11-23/30', '2034-11-12/30', '2035-11-01/30', '2036-10-21/29', '2037-10-10/30',
    '2038-09-30/29', '2039-09-19/30', '2040-09-08/29', '2041-08-28/30', '2042-08-17/30', '2043-08-06/30',
    '2044-07-26/29', '2045-07-16/29', '2046-07-05/30', '2047-06-25/29', '2048-06-13/30', '2049-06-02/30',
    '2050-05-22/30',
].map(text => {
    const [first, length] = text.split('/');
    const [year, month, day] = first.split('-').map(Number);
    const start = dayStart({ year, month, day }) / 1440;
    return { start, end: start + Number(length) };
});

export const isUmmAlQuraRamadan = (day: CalendarDay) => {
    const index = dayStart(day) / 1440;
    return RAMADANS.some(({ start, end }) => index >= start && index < end);
};
