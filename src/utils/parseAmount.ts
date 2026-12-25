/**
 * A typed amount in Turkish or English writing ("12,5", "12.5", "1.250,75", "100,000"); 0 when it is not a
 * positive number. A separator that stands alone with exactly three digits after it groups thousands,
 * otherwise it is the decimal mark. `decimalMark` is for small quantities such as grams: a lone one of it is
 * always the decimal mark, so "1.250" grams in English is one and a quarter.
 */
export const parseAmount = (text: string, decimalMark?: '.' | ','): number => {
    const value = text.replace(/\s/g, '');
    if (!/^\d*([.,]\d*)*$/.test(value)) return 0;
    const separators = value.match(/[.,]/g) ?? [];
    const last = Math.max(value.lastIndexOf('.'), value.lastIndexOf(','));
    let decimalAt = -1;
    if (new Set(separators).size === 2) {
        decimalAt = last;
    } else if (separators.length === 1) {
        const groups = value.length - last - 1 === 3 && /[1-9]/.test(value.slice(0, last)) && value[last] !== decimalMark;
        if (!groups) decimalAt = last;
    }
    const digits = (part: string) => part.replace(/[.,]/g, '');
    const number = Number(decimalAt < 0 ? digits(value) : `${digits(value.slice(0, decimalAt))}.${digits(value.slice(decimalAt + 1))}`);
    return Number.isFinite(number) && number > 0 ? number : 0;
};
