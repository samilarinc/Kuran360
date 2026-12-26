import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * A stored JSON value; null when there is none or it is damaged. A failed read rejects instead: the value may well be
 * there, so a caller about to write must stop rather than save over it.
 */
export const readStored = async (key: string): Promise<unknown> => {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return null;
    try {
        return JSON.parse(raw);
    } catch (error) {
        console.error(`Stored ${key} is damaged:`, error);
        return null;
    }
};
