import { PermissionsAndroid, Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { getLocalPath, getModelDir, VerseModel } from '@/services/verseModels';
import type { HeardSound } from '@/utils/phonemeAligner';
import { parseSoundTokens, SoundDecoder } from '@/utils/soundDecoder';
import { QuranSpeech, takeSamples } from '../../modules/quran-speech';

/** The small speech model in the native module, which gives token scores; the sounds are worked out here. */

let tokens: number[][] = [];

/** Loads the model from its downloaded files; the native module reuses it if already loaded. */
export const loadNativeSoundModel = async (model: VerseModel): Promise<void> => {
    const [network, tokenFile] = model.files;
    tokens = parseSoundTokens(await FileSystem.readAsStringAsync(getLocalPath(tokenFile)));
    await QuranSpeech!.loadSoundModel!(`${getModelDir(model)}/${network.split('/').pop()}`);
};

/** The sounds in a whole recording. */
export const hearSounds = async (audio: Float32Array): Promise<{ sounds: HeardSound[]; ms: number }> => {
    const scores = await QuranSpeech!.hearSounds!(QuranSpeech!.putSamples(audio));
    const decoder = new SoundDecoder(tokens);
    return { sounds: [...decoder.push(takeSamples(scores)), ...decoder.end()], ms: scores.ms };
};

/** On iOS the native module asks for the microphone itself. */
export const requestMicrophone = async (): Promise<void> => {
    if (Platform.OS !== 'android') return;
    const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    if (granted !== PermissionsAndroid.RESULTS.GRANTED) throw new Error('Microphone permission denied');
};

let lastSession = 0;

/** Follows the microphone; `stop` resolves once everything said has been heard. */
export const startNativeListening = async (
    model: VerseModel,
    { onSounds, onError }: { onSounds: (sounds: HeardSound[]) => void; onError: (error: Error) => void },
): Promise<{ stop: () => Promise<void>; cancel: () => void }> => {
    const id = ++lastSession;
    await requestMicrophone();
    await loadNativeSoundModel(model);
    const decoder = new SoundDecoder(tokens);
    const report = (sounds: HeardSound[]) => {
        if (sounds.length > 0) onSounds(sounds);
    };
    const subscriptions = [
        QuranSpeech!.addListener('onHeard', event => {
            // Taken even when it belongs to a session that was left, which frees it
            const scores = takeSamples(event);
            if (event.id === id) report(decoder.push(scores));
        }),
        QuranSpeech!.addListener('onListeningError', event => {
            if (event.id !== id) return;
            unsubscribe();
            onError(new Error(event.message));
        }),
    ];
    const unsubscribe = () => subscriptions.forEach(subscription => subscription.remove());
    try {
        await QuranSpeech!.startListening!(id);
    } catch (error) {
        unsubscribe();
        throw error;
    }
    return {
        stop: async () => {
            try {
                const rest = takeSamples(await QuranSpeech!.stopListening!());
                report([...decoder.push(rest), ...decoder.end()]);
            } catch (error: any) {
                onError(error);
            } finally {
                unsubscribe();
            }
        },
        cancel: () => {
            unsubscribe();
            QuranSpeech!.cancelListening!();
        },
    };
};
