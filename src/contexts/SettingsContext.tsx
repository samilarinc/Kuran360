import React, { createContext, useContext, useEffect, useRef, ReactNode } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '@/services/firebase';
import { useAuth } from './AuthContext';
import { useViewAs } from './ViewAsContext';
import { AppSettings, SettingsContextType } from '@/types';
import { DEFAULT_ARABIC_FONT_ID, DEFAULT_IMAGE_FONT_ID, DEFAULT_SURAH_FONT_SIZE } from '@/constants/fonts';
import { DEFAULT_TAFSIR_SOURCE } from '@/services/tafsir';
import { AVAILABLE_RECITERS, DEFAULT_RECITER_ID } from '@/constants/reciters';

const ASYNC_STORAGE_KEY = 'quran_app_settings';
// Rapid changes (toggles, font size steps) are saved once, after they settle
const PERSIST_DELAY_MS = 300;

const DEFAULT_SETTINGS: AppSettings = {
    selectedTranslations: [
        'Kur\'an Yolu (Diyanet İşleri)',
        'Elmalılı Meali (Orijinal)',
        'Ali Bulaç Meali'
    ],
    favoriteTranslation: 'Kur\'an Yolu (Diyanet İşleri)',
    autoplayEnabled: true,
    autoPipEnabled: true,
    showTransliteration: true,
    showWordTranslations: true,
    inlineWordTranslations: false,
    showWordRoots: true,
    tajweedColors: false,
    usePaginatedView: false,
    theme: 'system',
    audioTrackingEnabled: true,
    wordTrackingEnabled: true,
    // Settings are saved whole, so anyone who has saved settings keeps their reciter; only new installs get this
    selectedReciter: DEFAULT_RECITER_ID,
    playbackRate: 1.0,
    audioPlayMode: 'stopAtEnd',
    pageAudioMode: 'page',
    pagePlayMode: 'continue',
    repeatPerVerse: 3,
    repeatRangeCycles: 1,
    repeatGapMs: 0,
    arabicFont: DEFAULT_ARABIC_FONT_ID,
    imageArabicFont: DEFAULT_IMAGE_FONT_ID,
    quranPageFontSize: 28,
    surahFontSize: DEFAULT_SURAH_FONT_SIZE,
    quranPageTranslation: '',
    mealReaderTranslation: '',
    mealReaderMode: 'page',
    mealReaderLayout: 'verses',
    mealReaderFontSize: 18,
    mealReaderPage: 1,
    mealReaderSurah: 1,
    verseNumberStyle: 'latin',
    tafsirSource: DEFAULT_TAFSIR_SOURCE,
    prayerLocation: {
        id: '9541',
        cityName: 'Istanbul',
    },
    useGPSForPrayer: false,
    widgetVerseMode: 'prayer',
    widgetVerseMealOnly: true,
    widgetFixedVerse: { surah: 2, verse: 255 },
};

// Available translations from the JSON data
const AVAILABLE_TRANSLATIONS = [
    'Abdulbaki Gölpınarlı Meali',
    'Abdullah-Ahmet Akgül Meali',
    'Abdullah Parlıyan Meali',
    'Ahmet Tekin Meali',
    'Ahmet Varol Meali',
    'Ali Bulaç Meali',
    'Ali Fikri Yavuz Meali',
    'Bahaeddin Sağlam Meali',
    'Bayraktar Bayraklı Meali',
    'Besim Atalay Meali (1965)',
    'Cemal Külünkoğlu Meali',
    'Cemil Said (1924)',
    'Diyanet İşleri Meali (Eski)',
    'Diyanet İşleri Meali (Yeni)',
    'Kur\'an Yolu (Diyanet İşleri)',
    'Diyanet Vakfı Meali',
    'Edip Yüksel Meali',
    'Elmalılı Hamdi Yazır Meali',
    'Elmalılı Meali (Orijinal)',
    'Emrah Demiryent Meali',
    'Erhan Aktaş Meali',
    'Hasan Basri Çantay Meali',
    'Haydar Öztürk-Serkan Yılmaz Meali',
    'Hayrat Neşriyat Meali',
    'İhsan Aktaş Meali',
    'İlyas Yorulmaz Meali',
    'İsmayıl Hakkı Baltacıoğlu',
    'İsmail Hakkı İzmirli',
    'İsmail Yakıt',
    'Kadri Çelik Meali',
    'Mahmut Kısa Meali',
    'Mahmut Özdemir Meali',
    'Mehmet Çakır Meali',
    'Mehmet Çoban Meali',
    'Mehmet Okuyan Meali',
    'Mehmet Türk Meali',
    'Muhammed Esed Meali',
    'Mustafa Çavdar Meali',
    'Mustafa İslamoğlu Meali',
    'Orhan Kuntman Meali',
    'Osman Fırat Meali',
    'Ömer Nasuhi Bilmen Meali',
    'Suat Yıldırım Meali',
    'Şaban Piriş Meali',
    'Ümit Şimşek Meali',
    'Eski Anadolu Türkçesi',
    'Satıraltı Meal (1534)',
    'Bunyadov-Memmedeliyev',
    'M. Pickthall (English)',
    'Yusuf Ali (English)',
    'Süleyman Tevfik (1927)',
    'Süleymaniye Vakfı Meali',
    'Süleyman Ateş Meali',
    'Yaşar Nuri Öztürk Meali',
    'Ömer Çelik Meali',
    'Diyanet İşleri Kürtçe Meali (Latin)',
    'Diyanet İşleri Kürtçe Meali (Arapça)',
    'Özbek Diyanet Meali',
    'Özbekçe (Latin)',
    'Muhammed Hüseyin (R.A.) Meali (Âyetlere Göre Genişletilmiş)',
    'Hasan Elik-Muhammed Coşkun Meali (Tevhit Mesajı)',
];

// The prayer location belongs to this device (travel mode follows where the phone is), so it is kept in
// its own key, written at once, and wins over the copy in the cloud: that one can be another device's,
// or older than a change the debounced save didn't get to the cloud (offline, app closed)
const LOCAL_PRAYER_LOCATION_KEY = 'quran_app_prayer_location';

const readLocalSettings = async (): Promise<AppSettings> => {
    const localSettings = await AsyncStorage.getItem(ASYNC_STORAGE_KEY);
    return localSettings ? { ...DEFAULT_SETTINGS, ...JSON.parse(localSettings) } : DEFAULT_SETTINGS;
};

/** This device's prayer location; before the key existed, the one in the local settings copy */
const readLocalPrayerLocation = async (): Promise<AppSettings['prayerLocation']> => {
    const own = await AsyncStorage.getItem(LOCAL_PRAYER_LOCATION_KEY);
    if (own) return JSON.parse(own);
    const localSettings = await AsyncStorage.getItem(ASYNC_STORAGE_KEY);
    return localSettings ? JSON.parse(localSettings).prayerLocation : undefined;
};

const fetchSettings = async (userId?: string): Promise<AppSettings> => {
    if (!userId) {
        return readLocalSettings();
    }

    try {
        const ref = doc(db, 'users', userId, 'meta', 'settings');
        const snap = await getDoc(ref);
        if (snap.exists()) {
            const cloud = snap.data() as Partial<AppSettings>;
            const localLocation = await readLocalPrayerLocation();
            const merged = { ...DEFAULT_SETTINGS, ...cloud, ...(localLocation && { prayerLocation: localLocation }) };
            await AsyncStorage.setItem(ASYNC_STORAGE_KEY, JSON.stringify(merged));
            return merged;
        }
        const initialSettings = await readLocalSettings();
        await setDoc(ref, initialSettings);
        return initialSettings;
    } catch (error) {
        // Offline / Firestore unreachable — fall back to the last known local settings
        // instead of resetting the user's preferences to defaults.
        console.error('Error loading settings from Firestore, falling back to local cache:', error);
        return readLocalSettings();
    }
};

const persistSettings = async (settings: AppSettings, userId?: string) => {
    await AsyncStorage.setItem(ASYNC_STORAGE_KEY, JSON.stringify(settings));
    if (userId) {
        try {
            const ref = doc(db, 'users', userId, 'meta', 'settings');
            await setDoc(ref, settings, { merge: true });
        } catch (error) {
            // Offline — the AsyncStorage write above already succeeded, Firestore
            // will pick up the latest local value next time updateSettings runs online.
            console.error('Error saving settings to Firestore:', error);
        }
    }
};

// Admin viewing another user: their saved settings, read only (nothing is written here or to this device)
const fetchViewedSettings = async (userId: string): Promise<AppSettings> => {
    const snap = await getDoc(doc(db, 'users', userId, 'meta', 'settings'));
    return { ...DEFAULT_SETTINGS, ...(snap.data() as Partial<AppSettings> | undefined) };
};

const SettingsContext = createContext<SettingsContextType | undefined>(undefined);

interface SettingsProviderProps {
    children: ReactNode;
}

export const SettingsProvider: React.FC<SettingsProviderProps> = ({ children }) => {
    const { user } = useAuth();
    const queryClient = useQueryClient();
    const queryKey = ['settings', user?.uid ?? 'anon'];

    const { data, isPending } = useQuery({
        queryKey,
        queryFn: () => fetchSettings(user?.uid),
        // When auth resolves the key switches from 'anon' to the uid; keep showing the settings
        // already loaded instead of falling back to defaults (light theme flash) until Firestore answers.
        placeholderData: previous => previous,
    });
    const { viewAs } = useViewAs();
    const viewedKey = ['settings', 'viewAs', viewAs?.uid ?? null];
    const { data: viewedData } = useQuery({
        queryKey: viewedKey,
        queryFn: () => fetchViewedSettings(viewAs!.uid),
        enabled: !!viewAs,
        staleTime: Infinity,
    });
    const ownSettings = data ?? DEFAULT_SETTINGS;
    // Until the viewed user's settings arrive, keep the admin's own on screen
    const settings = viewAs ? viewedData ?? ownSettings : ownSettings;

    const mutation = useMutation({
        mutationFn: ({ updated, userId }: { updated: AppSettings; userId?: string }) => persistSettings(updated, userId),
    });

    // Saving is delayed, the in-memory settings are not: the screen updates at once and the
    // latest merged settings are written when the changes settle
    const persistTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const pendingSave = useRef<(() => void) | null>(null);
    const flushSave = () => {
        if (persistTimer.current) clearTimeout(persistTimer.current);
        persistTimer.current = null;
        pendingSave.current?.();
        pendingSave.current = null;
    };
    // Don't lose a pending save when the user changes (sign in/out) or the app unmounts
    useEffect(() => flushSave, [user?.uid]);

    const updateSettings = (newSettings: Partial<AppSettings>) => {
        // Viewing another user: changes only last on screen until the view ends
        if (viewAs) {
            queryClient.setQueryData(viewedKey, { ...(queryClient.getQueryData<AppSettings>(viewedKey) ?? settings), ...newSettings });
            return;
        }
        // Merge into the latest cached settings, not this render's copy, so updates made
        // in between (e.g. from another screen) aren't overwritten
        const updated = { ...(queryClient.getQueryData<AppSettings>(queryKey) ?? settings), ...newSettings };
        queryClient.setQueryData(queryKey, updated);
        if (newSettings.prayerLocation) {
            AsyncStorage.setItem(LOCAL_PRAYER_LOCATION_KEY, JSON.stringify(newSettings.prayerLocation))
                .catch(error => console.error('Error saving the prayer location:', error));
        }

        const userId = user?.uid;
        pendingSave.current = () => mutation.mutate({ updated: queryClient.getQueryData<AppSettings>(['settings', userId ?? 'anon']) ?? updated, userId });
        if (persistTimer.current) clearTimeout(persistTimer.current);
        persistTimer.current = setTimeout(flushSave, PERSIST_DELAY_MS);
    };

    const contextValue: SettingsContextType = {
        settings,
        updateSettings,
        availableTranslations: AVAILABLE_TRANSLATIONS,
        availableReciters: AVAILABLE_RECITERS,
    };

    // Don't render the app with default settings (light theme) before the saved ones are read
    if (isPending) {
        return null;
    }

    return (
        <SettingsContext.Provider value={contextValue}>
            {children}
        </SettingsContext.Provider>
    );
};

export const useSettings = (): SettingsContextType => {
    const context = useContext(SettingsContext);
    if (!context) {
        throw new Error('useSettings must be used within a SettingsProvider');
    }
    return context;
};
