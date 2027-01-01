import type { Options } from 'html2canvas';

/**
 * What react-native-view-shot gets for `html2canvas` on the web (metro.config.js): it imports the library at the top of
 * its file, which would put it into the main script. This way it is downloaded with the first picture made.
 */
const html2canvasLazy = async (element: HTMLElement, options?: Partial<Options>) => (await import('html2canvas')).default(element, options);

export default html2canvasLazy;
