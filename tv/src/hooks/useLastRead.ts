import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'tv_last_read';

export interface LastRead { surah: number; verse: number }

export async function loadLastRead(): Promise<LastRead | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const saved: LastRead = JSON.parse(raw);
    return saved.surah >= 1 && saved.surah <= 114 && saved.verse >= 1 ? saved : null;
  } catch {
    return null;
  }
}

export const saveLastRead = (position: LastRead) => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(position));
