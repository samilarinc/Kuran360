import AsyncStorage from '@react-native-async-storage/async-storage';
import type { UmrahSchool } from '@/data/umrahGuide';

/** Written by the umrah guide's school switch */
const SCHOOL_KEY = '@umrah_guide_school';

export const loadUmrahSchool = async (): Promise<UmrahSchool> => {
    try {
        return (await AsyncStorage.getItem(SCHOOL_KEY)) === 'shafii' ? 'shafii' : 'hanafi';
    } catch {
        return 'hanafi';
    }
};
