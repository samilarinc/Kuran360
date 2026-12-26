import { AppState, Platform } from 'react-native';
import i18n from '@/i18n';
import { UMRAH_DUAS } from '@/data/umrahDuas';
import { requestNotificationPermission } from '@/services/prayerTimes';
import { getLapTracking, subscribeLapTracking } from '@/services/lapTracking';
import { loadUmrahProgress, onUmrahProgressChanged, UmrahProgress } from '@/services/umrahProgress';
import { loadUmrahSchool } from '@/services/umrahSchool';
import { currentStep, UmrahProgressStep } from '@/utils/umrahSteps';
import { IhramNotificationNative } from '../../modules/ihram-notification';

/**
 * Keeps the phone's ihram notification in step with the umrah (modules/ihram-notification): on Android an ongoing one
 * on the lock screen, on iOS a quiet one when the next step changes while the app isn't open.
 */

const TALBIYAH = UMRAH_DUAS.flatMap(category => category.duas).find(dua => dua.id === 'ihram-1')!;

const buildContent = async (progress: UmrahProgress, step: UmrahProgressStep) => {
    const school = await loadUmrahSchool();
    const text = i18n.t('ihramNotification.next', { step: i18n.t(`umrahProgressScreen.ihram.steps.${step}`) });
    // The talbiyah ends where the tawaf begins
    const talbiyah = progress.tawafCount === 0 && progress.sayCount === 0 ? [TALBIYAH.arabic, TALBIYAH.transliteration] : [];
    return {
        title: i18n.t('umrahProgressScreen.ihram.active'),
        text,
        bigText: [text, ...talbiyah, i18n.t(`ihramNotification.prohibitions.${school}`)].join('\n'),
        channel: i18n.t('ihramNotification.channel'),
        duasLabel: i18n.t('ihramNotification.duas'),
        prohibitionsLabel: i18n.t('ihramNotification.prohibitionsButton'),
    };
};

const isTrackingStored = ({ tawafTracking, sayTracking }: UmrahProgress) => !!(tawafTracking || sayTracking);

let refresh: (() => void) | null = null;

/** Follows the umrah until the returned function is called. */
export const startIhramNotification = (): (() => void) => {
    const native = IhramNotificationNative;
    if (!native) return () => {};

    let progress: UmrahProgress | null = null;
    /** Left on by an app that was closed while counting: nothing is being counted now. */
    let staleFlag = false;
    let shown = '';
    let shownStep: UmrahProgressStep | null = null;
    let latest = 0;

    const sync = async (again = false) => {
        if (!progress) return;
        const run = ++latest;
        // Without a start time ihram was switched on in a version where the switch did nothing, maybe long ago
        if (!progress.isIhram || !progress.ihramStartedAt) {
            if (shown !== 'hidden') native.hide();
            shown = 'hidden';
            shownStep = null;
            return;
        }
        // The stored flag goes on before the counter's own notification appears and off after it is gone
        if (getLapTracking().active || (isTrackingStored(progress) && !staleFlag)) {
            if (shown !== 'paused') native.pause();
            shown = 'paused';
            return;
        }
        const step = currentStep(progress);
        const content = await buildContent(progress, step);
        if (run !== latest) return;
        const key = JSON.stringify(content);
        const changed = Platform.OS === 'ios' ? step !== shownStep : key !== shown;
        shown = key;
        shownStep = step;
        if (changed || again) native.show(content);
    };

    const setProgress = (next: UmrahProgress) => {
        if (!isTrackingStored(next)) staleFlag = false;
        progress = next;
        void sync();
    };
    const syncNow = () => { void sync(); };
    refresh = () => { void sync(true); };

    const unsubscribers = [
        onUmrahProgressChanged(setProgress),
        subscribeLapTracking(syncNow),
    ];
    i18n.on('languageChanged', syncNow);
    // Another way back for a notification that is gone, e.g. since the permission was given only now
    const appState = AppState.addEventListener('change', state => { if (state === 'active') refresh?.(); });
    void loadUmrahProgress().then(stored => {
        if (progress) return;
        staleFlag = isTrackingStored(stored);
        setProgress(stored);
    });

    return () => {
        latest++;
        progress = null;
        refresh = null;
        unsubscribers.forEach(unsubscribe => unsubscribe());
        i18n.off('languageChanged', syncNow);
        appState.remove();
    };
};

/** Asked when entering ihram; refused, everything else works the same. */
export const allowIhramNotification = async () => {
    if (!IhramNotificationNative) return;
    const granted = await requestNotificationPermission().catch(() => false);
    if (granted) refresh?.();
};
