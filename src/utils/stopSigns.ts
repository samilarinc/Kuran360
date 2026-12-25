/**
 * The source text is encoded for Diyanet's own font, which draws two stop signs at other signs' code points: ط (stop)
 * at U+06DC and ز (better to go on) at U+06D8. Every other font shows those as س and م, and م means "must stop".
 * The rest of Diyanet's signs are in the fonts themselves (scripts/build_quran_fonts.py).
 * One character for one, so offsets into the text (tajweed.json) stay valid.
 */
export const withStandardStopSigns = (text: string): string =>
    text.replace(/\u06DC/g, '\u0615').replace(/\u06D8/g, '\u0617');

const STACKED = /[\u0615\u0617\u06D6-\u06E2]{2}/;

/** Whether two stop signs sit on top of each other in the text (رَيْبَۚۛ). */
export const hasStackedStopSigns = (text: string): boolean => STACKED.test(text);
