import { parseAmount } from '@/utils/parseAmount';

describe('parseAmount', () => {
    it.each([
        ['12.5', 12.5], ['12,5', 12.5], ['6123.45', 6123.45], ['85000,50', 85000.5],
        ['1.250,75', 1250.75], ['1,250.75', 1250.75], ['1,250,000', 1250000], ['1.250.000', 1250000],
        ['100,000', 100000], ['100.000', 100000], ['1 250', 1250], ['750', 750], ['12.', 12], ['.5', 0.5], ['0,125', 0.125],
    ])('reads %s', (text, value) => {
        expect(parseAmount(text)).toBe(value);
    });

    it('keeps a lone decimal mark of the language for gram fields', () => {
        expect(parseAmount('1.250', '.')).toBe(1.25);
        expect(parseAmount('1.250', ',')).toBe(1250);
        expect(parseAmount('1,250', ',')).toBe(1.25);
        expect(parseAmount('1,250', '.')).toBe(1250);
    });

    it('reads anything else as 0', () => {
        expect(['', ',', 'abc', '-5', '12 TL'].map(text => parseAmount(text))).toEqual([0, 0, 0, 0, 0]);
    });
});
