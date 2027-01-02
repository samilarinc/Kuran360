/** Small in the middle of a name */
const SMALL_WORDS = new Set(['ve', 'ile', 'and', 'of', 'the']);

/** "merkez camii" → "Merkez Camii". A name with any capital in it was typed on purpose and stays as it is. */
export const titleCaseName = (name: string, language: string) => {
    const locale = language.startsWith('tr') ? 'tr-TR' : 'en-US';
    if (name !== name.toLocaleLowerCase(locale)) return name;
    return name.replace(/[^\s(/-]+/g, (word, at: number) =>
        (at > 0 && SMALL_WORDS.has(word) ? word : word.charAt(0).toLocaleUpperCase(locale) + word.slice(1)));
};
