import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/**
 * False on the Android builds before vc56, which still get this JavaScript over the air. They lack expo-network, the
 * Cuma silence and the Cami and Hilal icons, which all came with the same build.
 */
export const HAS_VC56_NATIVE = Platform.OS !== 'android' || !!requireOptionalNativeModule('ExpoNetwork');

/** False on the builds before the calendar leaf widget, whose default app icon is still the green one (no Green to pick). */
export const HAS_LEAF_NATIVE = !!requireOptionalNativeModule<{ setLeafSettings?: unknown }>('PrayerNotification')?.setLeafSettings;

/** False on the builds before the widget slots, the blank widgets whose designs come from JavaScript. */
export const HAS_SLOTS_NATIVE = !!requireOptionalNativeModule<{ setSlots?: unknown }>('PrayerNotification')?.setSlots;
