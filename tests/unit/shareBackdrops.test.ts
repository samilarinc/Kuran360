import { buildBackdrop, isTallFormat, SHARE_BACKDROPS, shapesToSvg } from '@/utils/shareBackdrops';
import { computeStoryLayout, estimateWrap } from '@/utils/storyLayout';

describe('share backdrops', () => {
    it('draws every backdrop as SVG for a story and a square', () => {
        for (const id of SHARE_BACKDROPS) {
            for (const [w, h] of [[1080, 1920], [1080, 1080], [1500, 500]]) {
                const b = buildBackdrop(id, w, h);
                const svg = shapesToSvg(w, h, b.shapes);
                expect(svg.startsWith('<svg')).toBe(true);
                expect(svg).not.toContain('NaN');
                expect(b.textBottom).toBeGreaterThan(h * 0.5);
                expect(b.textBottom).toBeLessThanOrEqual(h);
            }
        }
    });

    it('draws the same stars every time, so the preview matches the shared picture', () => {
        expect(shapesToSvg(1080, 1920, buildBackdrop('night', 1080, 1920).shapes))
            .toBe(shapesToSvg(1080, 1920, buildBackdrop('night', 1080, 1920).shapes));
    });

    it('treats 9:16 as a story and the square as a post', () => {
        expect(isTallFormat(1080, 1920)).toBe(true);
        expect(isTallFormat(1080, 1080)).toBe(false);
    });
});

describe('story layout', () => {
    const text = { arabic: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ', translation: '“Rahmân ve Rahîm olan Allah’ın adıyla.”', reference: 'Fâtiha Suresi, 1. Ayet' };

    it('keeps the verse between the mark and the skyline', () => {
        const night = buildBackdrop('night', 1080, 1920);
        const layout = computeStoryLayout(text, 1080, 1920, night.textBottom, 1, estimateWrap(text));
        expect(layout.arabic.top).toBeGreaterThan(layout.mark.labelY);
        expect(layout.reference.y).toBeLessThan(night.textBottom);
    });

    it('shrinks a long passage until it fits', () => {
        const long = { ...text, arabic: text.arabic.repeat(12), translation: text.translation.repeat(12) };
        const layout = computeStoryLayout(long, 1080, 1920, 1920, 1, estimateWrap(long));
        const short = computeStoryLayout(text, 1080, 1920, 1920, 1, estimateWrap(text));
        expect(layout.arabic.size).toBeLessThan(short.arabic.size);
        expect(layout.reference.y).toBeLessThan(layout.content.bottom + layout.reference.size);
    });
});
