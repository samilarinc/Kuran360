import { wholePixels } from '@/utils/wholePixels';

// What React Native does with a padding: float32 dp, times the screen density, floored to whole pixels
const nativePixels = (dp: number, density: number) => Math.floor(Math.fround(Math.fround(dp) * Math.fround(density)));

test('mark room is a whole number of pixels on every screen density', () => {
    for (const density of [1, 1.5, 2, 2.25, 2.55, 2.625, 2.75, 2.8125, 3, 3.375, 3.5, 4]) {
        for (let dp = 0; dp <= 60; dp += 0.5) {
            const pixels = Math.round(dp * density);
            const padding = wholePixels(dp, density);
            expect(nativePixels(padding, density)).toBe(pixels);
            // Yoga treats less than 0.0001 px as no fraction; two paddings share it
            expect(Math.abs(padding * density - pixels)).toBeLessThan(0.00005);
        }
    }
});
