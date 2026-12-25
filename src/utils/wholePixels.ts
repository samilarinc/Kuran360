/**
 * A padding in whole pixels, a hair over so the native side's floor() can't lose one. Android's TextView draws into
 * its bottom padding only when the view is exactly as tall as its text and paddings; a fraction of a pixel makes it
 * clip there.
 */
export const wholePixels = (dp: number, ratio: number): number => (Math.round(dp * ratio) + 0.00002) / ratio;
