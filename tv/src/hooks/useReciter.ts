import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AVAILABLE_RECITERS, Reciter } from '../../../src/constants/reciters';

const STORAGE_KEY = 'tv_reciter';

/** The chosen reciter of this TV, kept on the device */
export function useReciter() {
  const [reciterId, setReciterId] = React.useState(AVAILABLE_RECITERS[0].id);

  React.useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then(saved => {
      if (saved && AVAILABLE_RECITERS.some(r => r.id === saved)) setReciterId(saved);
    });
  }, []);

  const select = React.useCallback((id: string) => {
    setReciterId(id);
    AsyncStorage.setItem(STORAGE_KEY, id);
  }, []);

  const reciter: Reciter = AVAILABLE_RECITERS.find(r => r.id === reciterId) ?? AVAILABLE_RECITERS[0];
  return { reciter, reciters: AVAILABLE_RECITERS, select };
}
