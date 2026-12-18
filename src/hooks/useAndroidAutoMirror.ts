import { useEffect, useMemo, useRef, useState } from 'react';
import type { Verse as VerseType } from '@/types';
import { useSettings } from '@/contexts/SettingsContext';
import type { useAudioPlayer } from '@/hooks/useAudioPlayer';
import {
    AutoPlayback, getAndroidAutoPlayback, isAndroidAutoActive, isAndroidAutoAvailable, pauseAndroidAutoPlayback,
    playOnAndroidAuto, resumeAndroidAutoPlayback, skipAndroidAutoPlayback, subscribeAndroidAutoPlayback,
} from '@/services/androidAuto';

type PhonePlayer = ReturnType<typeof useAudioPlayer>;

/** The app's verse id: surah and verse, three digits each */
const verseId = (surah: number, verse: number) => `${String(surah).padStart(3, '0')}${String(verse).padStart(3, '0')}`;

/**
 * The verse the car plays, for the audio bar and the verse highlight on screen: the verse the phone started when it is
 * that one, otherwise a stand-in with the real id (title, "go to verse" and the highlight need nothing more). Word
 * tracking stays off: the car's position is estimated between its events, too loose to follow words.
 */
const autoVerse = (playback: AutoPlayback, started: VerseType | null): VerseType => {
    if (started && started.surahNumber === playback.surah && started.number === playback.verse) return started;
    return {
        id: verseId(playback.surah, playback.verse),
        number: playback.verse,
        surahNumber: playback.surah,
        arabicText: '',
        translation: '',
        transliteration: '',
        wordTranslations: [],
    };
};

/**
 * Android Auto plays on its own player (modules/android-auto); this makes it one shared playback with the phone, like
 * a music app. While a car is connected, verses started on the phone (verse play, read on from a verse, the audio
 * bar's play/next/previous) play in the car's player, and the audio bar shows and controls it. What the car's player
 * can't do (whole pages, repeat ranges, reciter previews) plays on the phone and pauses the car; without a car the
 * phone plays as before, and the car starting playback stops the phone.
 * Elsewhere (iOS, web, builds without the module) it returns the phone player unchanged.
 */
export const useAndroidAutoMirror = (phone: PhonePlayer): PhonePlayer => {
    // What the car plays, shown since it last started playing; null once stopped from the phone or the phone took over
    const [car, setCar] = useState<AutoPlayback | null>(() => {
        const playback = getAndroidAutoPlayback();
        return playback?.isPlaying ? playback : null;
    });
    // The last verse the phone started in the car, to show it in full while the car plays it
    const startedRef = useRef<VerseType | null>(null);
    const phoneBusy = !!phone.audioState.currentVerse || phone.audioState.isLoading;
    const phoneBusyRef = useRef(phoneBusy);
    phoneBusyRef.current = phoneBusy;
    const { settings } = useSettings();
    const rateRef = useRef(settings.playbackRate);
    rateRef.current = settings.playbackRate;
    // When the last car event arrived, to estimate the position between events
    const carAtRef = useRef(0);
    const phoneStopRef = useRef(phone.stop);
    phoneStopRef.current = phone.stop;

    useEffect(() => {
        if (!isAndroidAutoAvailable) return;
        return subscribeAndroidAutoPlayback(playback => {
            if (!playback) {
                // The car's player is gone (service stopped): the phone player takes over as before
                setCar(null);
                return;
            }
            if (playback.isPlaying) {
                // The car plays: only one plays
                if (phoneBusyRef.current) phoneStopRef.current().catch(() => { });
                carAtRef.current = Date.now();
                setCar(playback);
            } else {
                // Paused in the car: keep showing it, paused (unless the phone already dismissed it)
                carAtRef.current = Date.now();
                setCar(prev => (prev ? playback : null));
            }
        });
    }, []);

    return useMemo(() => {
        if (!isAndroidAutoAvailable) return phone;

        // The phone starts its own playback: the car pauses first
        const takeOver = <A extends unknown[], R>(fn: (...args: A) => R) => (...args: A): R => {
            pauseAndroidAutoPlayback();
            setCar(null);
            return fn(...args);
        };

        /** With a car connected, plays the verse in the car's player (stopping the phone's); false otherwise */
        const playInCar = (verse: VerseType): boolean => {
            if (!isAndroidAutoActive()) return false;
            if (!playOnAndroidAuto(verse.surahNumber, verse.number)) return false;
            if (phoneBusyRef.current) phone.stop().catch(() => { });
            startedRef.current = verse;
            setCar({ surah: verse.surahNumber, verse: verse.number, isPlaying: true, position: 0, duration: 0 });
            return true;
        };
        const carOrPhone = (fn: (verse: VerseType) => Promise<void>) => async (verse: VerseType) => {
            if (playInCar(verse)) return;
            await takeOver(fn)(verse);
        };
        // The verse buttons: the verse playing stops (in the car: pauses), any other verse plays
        const carOrPhoneToggle = (fn: (verse: VerseType) => Promise<void>) => async (verse: VerseType) => {
            const showsCar = !!car && !phoneBusy;
            if (showsCar && car.isPlaying && car.surah === verse.surahNumber && car.verse === verse.number) {
                pauseAndroidAutoPlayback();
                return;
            }
            const phonePlaysIt = phone.audioState.isPlaying && phone.audioState.currentVerse?.surahNumber === verse.surahNumber
                && phone.audioState.currentVerse?.number === verse.number;
            if (!phonePlaysIt && playInCar(verse)) return;
            await takeOver(fn)(verse);
        };

        const wrapped: PhonePlayer = {
            ...phone,
            playVerse: carOrPhone(phone.playVerse),
            playFromVerse: carOrPhone(phone.playFromVerse),
            toggleFromVerse: carOrPhoneToggle(phone.toggleFromVerse),
            toggleVerse: carOrPhoneToggle(phone.toggleVerse),
            // The car's player plays verse by verse only: these stay on the phone
            playPage: takeOver(phone.playPage),
            startRepeat: takeOver(phone.startRepeat),
            playPreviewWithReciter: takeOver(phone.playPreviewWithReciter),
        };
        if (!car || phoneBusy) return wrapped;

        // The phone is idle and the car plays: the bar shows the car's playback and controls it
        const pauseCar = async () => pauseAndroidAutoPlayback();
        const resumeCar = async () => resumeAndroidAutoPlayback();
        const carVerse = autoVerse(car, startedRef.current);
        // The car sends its position only on changes (verse, play/pause, ready); in between it is estimated from the
        // clock and the speed, so the progress line moves
        const subscribeToCarPosition: PhonePlayer['subscribeToPosition'] = listener => {
            const tick = () => {
                const elapsed = car.isPlaying ? (Date.now() - carAtRef.current) * rateRef.current : 0;
                const position = (car.position ?? 0) + elapsed;
                listener(carVerse.id, car.duration ? Math.min(position, car.duration) : position);
            };
            tick();
            if (!car.isPlaying) return () => { };
            const timer = setInterval(tick, 250);
            return () => clearInterval(timer);
        };
        return {
            ...wrapped,
            audioState: {
                ...phone.audioState,
                currentVerse: carVerse,
                fromCar: true,
                isPlaying: car.isPlaying,
                isLoading: false,
                loadError: false,
                page: null,
                position: car.position ?? 0,
                duration: car.duration ?? 0,
            },
            subscribeToPosition: subscribeToCarPosition,
            pause: pauseCar,
            resume: resumeCar,
            togglePlayPause: car.isPlaying ? pauseCar : resumeCar,
            skip: command => {
                if (!skipAndroidAutoPlayback(command === 'next')) phone.skip(command);
            },
            stop: async () => {
                pauseAndroidAutoPlayback();
                setCar(null);
            },
        };
    }, [phone, car, phoneBusy]);
};
