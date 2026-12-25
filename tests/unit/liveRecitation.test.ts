import { LiveRecitation, LiveRecitationEvent, mapReferenceWords } from '@/utils/liveRecitation';

const reference = {
    4: ['وَلَلْـَٔاخِرَةُ', 'خَيْرٌۭ', 'لَّكَ', 'مِنَ', 'ٱلْأُولَىٰ'],
    5: ['وَلَسَوْفَ', 'يُعْطِيكَ', 'رَبُّكَ', 'فَتَرْضَىٰٓ'],
    6: ['أَلَمْ', 'يَجِدْكَ', 'يَتِيمًۭا', 'فَـَٔاوَىٰ'],
};
// The app folds particles into the next word
const displayed = {
    4: ['وَلَلْاٰخِرَةُ', 'خَيْرٌ', 'لَكَ', 'مِنَ الْاُو۫لٰى'],
    5: ['وَلَسَوْفَ', 'يُعْط۪يكَ', 'رَبُّكَ', 'فَتَرْضٰى'],
    6: ['اَلَمْ يَجِدْكَ', 'يَت۪يمًا', 'فَاٰوٰى'],
};
const at = (ayah: number, word: number) => ({ surah: 93, ayah, word });
const position = (from: [number, number], to: [number, number]): LiveRecitationEvent => ({
    type: 'position', state: 'locked', observed: [{ word: at(...to), span: { start: at(...from), end: at(...to) } }],
});
const checker = (state: 'suspected' | 'confirmed' | 'resolved', errorClass: string, ayah: number, word: number, due?: true): LiveRecitationEvent =>
    ({ type: 'checker', id: `${ayah}:${word}`, state, errorClass, location: at(ayah, word), due });
const statuses = (recitation: LiveRecitation, verse: number, final = false) =>
    recitation.getResult(verse, final).words.map(word => word.status);
const start = () => new LiveRecitation(93, 4, 6, reference, displayed);

describe('mapReferenceWords', () => {
    it('lays the reference words over the displayed ones', () => {
        expect(mapReferenceWords(reference[4], displayed[4])).toEqual([[0], [1], [2], [3], [3]]);
        expect(mapReferenceWords(reference[6], displayed[6])).toEqual([[0], [0], [1], [2]]);
    });
});

describe('LiveRecitation', () => {
    it('opens words as they are heard', () => {
        const recitation = start();
        recitation.apply(position([4, 1], [4, 3]));
        expect(statuses(recitation, 4)).toEqual(['ok', 'ok', 'ok', 'unread']);
        expect(statuses(recitation, 4, true)).toEqual(['ok', 'ok', 'ok', 'missed']);
        expect(recitation.completed).toBe(false);
        recitation.apply(position([4, 1], [6, 4]));
        expect(recitation.completed).toBe(true);
        expect(recitation.getResult(5, true).accuracy).toBe(1);
    });

    it('marks everything between two heard places as skipped', () => {
        const recitation = start();
        recitation.apply(position([4, 1], [5, 1]));
        recitation.apply(position([6, 1], [6, 2]));
        recitation.apply(checker('confirmed', 'skipped_passage', 5, 2));
        expect(statuses(recitation, 5, true)).toEqual(['ok', 'missed', 'missed', 'missed']);
        expect(recitation.reachedVerses).toEqual([4, 5, 6]);
    });

    it('shows a skipped word once it is due and clears it when it is recovered', () => {
        const recitation = start();
        recitation.apply(position([4, 1], [5, 4]));
        recitation.apply(checker('suspected', 'omitted_word', 5, 2));
        expect(statuses(recitation, 5)[1]).toBe('ok');
        recitation.apply(checker('suspected', 'omitted_word', 5, 2, true));
        expect(statuses(recitation, 5)[1]).toBe('missed');
        recitation.apply(checker('resolved', 'omitted_word', 5, 2));
        expect(statuses(recitation, 5)[1]).toBe('ok');
    });

    it('marks a wrong word', () => {
        const recitation = start();
        recitation.apply(position([4, 1], [6, 4]));
        recitation.apply(checker('confirmed', 'wrong_word', 6, 3));
        expect(statuses(recitation, 6, true)).toEqual(['ok', 'wrong', 'ok']);
    });
});
