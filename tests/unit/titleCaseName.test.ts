import { titleCaseName } from '@/utils/titleCaseName';

describe('titleCaseName', () => {
    it.each([
        ['marmara üniversitesi ilahiyat fakültesi', 'Marmara Üniversitesi İlahiyat Fakültesi'],
        ['m5 metro mescidi', 'M5 Metro Mescidi'],
        ['ışık camii (alt kat)', 'Işık Camii (Alt Kat)'],
        ['kadın ve erkek şadırvanı', 'Kadın ve Erkek Şadırvanı'],
    ])('gives %s its capitals', (typed, wanted) => expect(titleCaseName(typed, 'tr')).toBe(wanted));

    it.each(['ODTÜ mescidi', 'Bilkent Mescid', 'iPark mescidi', ''])('leaves %s as it was typed', name =>
        expect(titleCaseName(name, 'tr')).toBe(name));

    it('has no Turkish İ in another language', () => expect(titleCaseName('islington mosque', 'en')).toBe('Islington Mosque'));
});
