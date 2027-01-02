/** Cuts a text into parts of at most `limit` characters at the best place near the end: a paragraph, a sentence, a space. */
export const splitText = (text: string, limit: number): string[] => {
    const parts: string[] = [];
    let from = 0;
    while (text.length - from > limit) {
        const part = text.slice(from, from + limit);
        const cut = ['\n\n', '\n', '. ', ' ']
            .map(mark => ({ at: part.lastIndexOf(mark), length: mark.length }))
            .find(({ at }) => at > limit / 2);
        let length = cut ? cut.at + cut.length : limit;
        // Never between the two halves of a character
        if (/[\uD800-\uDBFF]/.test(text[from + length - 1])) length--;
        parts.push(text.slice(from, from + length));
        from += length;
    }
    parts.push(text.slice(from));
    return parts;
};
