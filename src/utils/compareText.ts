/** The order of a plain sort(), the same in every language; for dates, keys and other text not shown as a sorted list. */
export const compareText = (a: string, b: string): number => {
    if (a === b) return 0;
    return a < b ? -1 : 1;
};
