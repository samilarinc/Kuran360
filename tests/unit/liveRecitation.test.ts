import fs from 'fs';
import path from 'path';
import { checkSounds, LiveRecitation, mapReferenceWords, SurahSounds } from '@/utils/liveRecitation';
import type { HeardSound } from '@/utils/phonemeAligner';

const reference: SurahSounds = JSON.parse(fs.readFileSync(path.join(__dirname, '../../public/phonemes/93.json'), 'utf8'));
// The app folds particles into the next word
const displayed = {
    4: ['وَلَلْاٰخِرَةُ', 'خَيْرٌ', 'لَكَ', 'مِنَ الْاُو۫لٰى'],
    5: ['وَلَسَوْفَ', 'يُعْط۪يكَ', 'رَبُّكَ', 'فَتَرْضٰى'],
    6: ['اَلَمْ يَجِدْكَ', 'يَت۪يمًا', 'فَاٰوٰى'],
};
/** The words' first form: joined to the next one. */
const said = (verse: number, from = 1, to = 99) =>
    reference.verses[verse - 1].sounds.slice(from - 1, to).map(forms => forms.split('|')[0]).join('');

// In the order of the model's ids, from 2
const SOUNDS = Array.from('ءبتثجحخدذرزسشصضطظعغفقكلمنهوياۦۥَُِ۪ـٲڇں۾ؙۜ');
const hear = (text: string): HeardSound[] => Array.from(text).map(sound => {
    const id = SOUNDS.indexOf(sound) + 2;
    return { id, scores: Array.from({ length: 44 }, (_, i) => (i === id ? 0 : -12)) };
});
const follow = (...texts: string[]) => {
    const recitation = new LiveRecitation(4, 6, reference, displayed);
    for (const text of texts) {
        const sounds = hear(text);
        for (let i = 0; i < sounds.length; i += 6) recitation.push(sounds.slice(i, i + 6));
    }
    return recitation;
};
const statuses = (recitation: LiveRecitation, verse: number, final = false) =>
    recitation.getResult(verse, final).words.map(word => word.status);
const allOk = (recitation: LiveRecitation) =>
    [4, 5, 6].every(verse => statuses(recitation, verse, true).every(status => status === 'ok'));

describe('mapReferenceWords', () => {
    it('lays the reference words over the displayed ones', () => {
        const words = (verse: number) => reference.verses[verse - 1].words;
        expect(mapReferenceWords(words(4), displayed[4])).toEqual([[0], [1], [2], [3], [3]]);
        expect(mapReferenceWords(words(6), displayed[6])).toEqual([[0], [0], [1], [2]]);
    });
});

describe('LiveRecitation', () => {
    it('opens words as they are heard', () => {
        const recitation = follow(said(4, 1, 3));
        expect(statuses(recitation, 4)).toEqual(['ok', 'ok', 'ok', 'unread']);
        expect(statuses(recitation, 4, true)).toEqual(['ok', 'ok', 'ok', 'missed']);
        expect(recitation.current).toEqual({ verse: 4, word: 3 });
        expect(recitation.completed).toBe(false);
    });

    it('accepts a clean reading, with or without besmele, however long the pauses', () => {
        for (const intro of ['', reference.intro.slice(5).map(form => form.split('|')[0]).join(''), reference.intro.map(form => form.split('|')[0]).join('')]) {
            const recitation = follow(intro, said(4), said(5), said(6));
            expect(allOk(recitation)).toBe(true);
            expect(recitation.completed).toBe(true);
            expect(recitation.reachedVerses).toEqual([4, 5, 6]);
        }
    });

    it('marks a wrong vowel, letter and word, and nothing else', () => {
        const wrong = (from: string, to: string) => {
            const text = said(5);
            expect(text).toContain(from);
            return statuses(follow(said(4), text.replace(from, to), said(6)), 5, true);
        };
        const third = ['ok', 'ok', 'wrong', 'ok'];
        expect(wrong('رَبُك', 'رَبِك')).toEqual(third);
        expect(wrong('رَبُك', 'رَمُك')).toEqual(third);
        expect(wrong('رَبُكَ', 'سَمِيعُ')).toEqual(third);
    });

    it('forgives a letter an accent blurs, but not a different one', () => {
        const second = (from: string, to: string) => {
            expect(said(4, 2, 2)).toContain(from);
            return statuses(follow(said(4, 1, 1), said(4, 2, 2).replace(from, to), said(4, 3)), 4, true)[1];
        };
        expect(second('خ', 'ه')).toBe('ok');
        expect(second('خ', 'ح')).toBe('ok');
        expect(second('خ', 'س')).toBe('wrong');
    });

    it('waits for what follows before calling a word wrong', () => {
        const text = said(4, 1, 2).replace('خَي', 'سَي');
        expect(statuses(follow(text), 4)[1]).toBe('ok');
        expect(statuses(follow(text, said(4, 3)), 4)[1]).toBe('wrong');
    });

    it('marks skipped words and verses', () => {
        expect(statuses(follow(said(4), said(5, 1, 2), said(5, 4), said(6)), 5)).toEqual(['ok', 'ok', 'missed', 'ok']);
        const recitation = follow(said(4), said(6));
        expect(statuses(recitation, 5)).toEqual(['missed', 'missed', 'missed', 'missed']);
        expect(statuses(recitation, 6)).toEqual(['ok', 'ok', 'ok']);
    });

    it('takes a mistake back when the passage is read again', () => {
        const mistaken = said(5).replace('رَبُك', 'رَمُك');
        expect(allOk(follow(said(4), mistaken, said(5), said(6)))).toBe(true);
    });

    it('lets the reader stop within a word and start it over', () => {
        expect(allOk(follow(said(4), said(5, 1, 1), 'يُعطِ', said(5, 1), said(6)))).toBe(true);
    });

    it('keeps what left the window', () => {
        const again = Array.from({ length: 12 }, () => said(4)).join('');
        const recitation = follow(said(4), said(5).replace('رَبُك', 'رَمُك'), said(6), again);
        expect(statuses(recitation, 5, true)).toEqual(['ok', 'ok', 'wrong', 'ok']);
        expect(statuses(recitation, 6, true)).toEqual(['ok', 'ok', 'ok']);
    });

    it('hears nothing of the passage in other speech', () => {
        expect(follow('مَرحَبَنكَيفَحَالُك').reachedVerses).toEqual([]);
    });
});

describe('checkSounds', () => {
    const check = (text: string) => checkSounds(reference, 4, displayed[4], hear(text)).words.map(word => word.status);

    it('passes a verse read right and marks a skipped word', () => {
        expect(check(said(4))).toEqual(['ok', 'ok', 'ok', 'ok']);
        expect(check(said(4, 1, 1) + said(4, 3))).toEqual(['ok', 'missed', 'ok', 'ok']);
    });
});
