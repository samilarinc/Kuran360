/** The scene has the sky's own colours in every theme; these lie over them */
export const GILDING = '#E3C27E';
/** Gilding that is seen on a pale sky */
export const DARK_GILDING = '#8A5E14';
export const INK = '#0C231B';
export const PAPER = '#F7F3E4';

/** Above this altitude of the sun the sky is light enough for ink; paper needs a shadow while it is nearly so */
export const onSky = (altitude: number) => (altitude >= 0.3 ? { color: INK } : {
    color: PAPER, textShadowColor: '#0C231B99', textShadowRadius: 5, textShadowOffset: { width: 0, height: 0 },
});

const channel = (hex: string, at: number) => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string) => 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);

/** Ink or paper, whichever reads better on the colour */
export const textOn = (hex: string) => {
    const light = luminance(hex) + 0.05;
    return (luminance(PAPER) + 0.05) / light > light / (luminance(INK) + 0.05) ? PAPER : INK;
};
