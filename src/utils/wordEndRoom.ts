import { Platform, TextStyle } from 'react-native';

/**
 * Android measures a Text to exactly its word's width, and some phones then draw the word a little wider: its last
 * letter wraps to a second line that is never shown (يُعْطٖيكَ without its ك). A no-break space after a word that
 * sits in its own Text gives the box room, and is what wraps if the word still doesn't fit.
 */
export const WORD_END = Platform.OS === 'android' ? '\u00A0' : '';

/** Takes that space (about 0.2 em in the Quran fonts) back out of the layout, so words stay where they were. */
export const wordEndStyle = (fontSize: number): TextStyle | null =>
    Platform.OS === 'android' ? { marginLeft: -Math.round(fontSize * 0.2) } : null;
