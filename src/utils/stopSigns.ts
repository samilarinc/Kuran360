/**
 * The source text is encoded for Diyanet's own font, which draws two stop signs at other signs' code points: ط (stop)
 * at U+06DC and ز (better to go on) at U+06D8. Every other font shows those as س and م, and م means "must stop".
 * One character for one, so offsets into the text (tajweed.json) stay valid.
 */
export const withStandardStopSigns = (text: string): string =>
    text.replace(/\u06DC/g, '\u0615').replace(/\u06D8/g, '\u0617');
