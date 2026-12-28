import AsyncStorage from '@react-native-async-storage/async-storage';

/** 'pending' until the tour is finished or skipped, so closing the app halfway shows it again */
const WELCOME_KEY = 'welcome.v1';

let pending = false;

/**
 * Notes whether this device is new. Runs before anything else writes to the storage: a device that already holds
 * something was in use before the tour existed, and doesn't get it.
 */
export const initWelcome = async (): Promise<void> => {
    try {
        const state = await AsyncStorage.getItem(WELCOME_KEY);
        if (state) {
            pending = state === 'pending';
            return;
        }
        // Firebase keeps notes of its own on the web, for first visitors too
        const keys = (await AsyncStorage.getAllKeys()).filter(key => !/^(firebase|firestore)/.test(key));
        pending = keys.length === 0;
        await AsyncStorage.setItem(WELCOME_KEY, pending ? 'pending' : 'done');
    } catch (error) {
        console.warn('Could not read whether the tour was seen:', error);
    }
};

export const isWelcomePending = () => pending;

export const finishWelcome = () => {
    pending = false;
    AsyncStorage.setItem(WELCOME_KEY, 'done').catch(error => console.warn('Could not save that the tour was seen:', error));
};
