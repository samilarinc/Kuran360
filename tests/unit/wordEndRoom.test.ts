import { Platform } from 'react-native';

const load = (os: typeof Platform.OS): typeof import('@/utils/wordEndRoom') => {
    let loaded!: typeof import('@/utils/wordEndRoom');
    jest.isolateModules(() => {
        jest.doMock('react-native', () => ({ Platform: { OS: os } }));
        loaded = require('@/utils/wordEndRoom');
    });
    return loaded;
};

test('on Android a word ends with a no-break space whose width is taken back', () => {
    const { WORD_END, wordEndStyle } = load('android');
    expect(WORD_END).toBe('\u00A0');
    expect(wordEndStyle(30)).toEqual({ marginLeft: -6 });
});

test('elsewhere words are left alone', () => {
    const { WORD_END, wordEndStyle } = load('web');
    expect(WORD_END).toBe('');
    expect(wordEndStyle(30)).toBeNull();
});
