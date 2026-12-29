import en from '@/locales/en.json';
import tr from '@/locales/tr.json';

const keysOf = (node: object, path = ''): string[] =>
    Object.entries(node).flatMap(([key, value]) =>
        (value && typeof value === 'object' && !Array.isArray(value) ? keysOf(value, `${path}${key}.`) : [`${path}${key}`]));

// Turkish has a form of its own for 1 too: without it the key itself is shown on the screen
test.each([['tr', tr], ['en', en]])('every counted text in %s has both its forms', (_language, texts) => {
    const keys = new Set(keysOf(texts));
    const missing = [...keys].flatMap(key => {
        const [, base, form] = /^(.*)_(one|other)$/.exec(key) ?? [];
        if (!base || keys.has(base)) return [];
        const pair = `${base}_${form === 'one' ? 'other' : 'one'}`;
        return keys.has(pair) ? [] : [pair];
    });
    expect(missing).toEqual([]);
});
