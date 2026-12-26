import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/**
 * False on the Android builds before vc56, which still get this JavaScript over the air. They lack expo-network, the
 * Cuma silence and the Cami and Hilal icons, which all came with the same build.
 */
export const HAS_VC56_NATIVE = Platform.OS !== 'android' || !!requireOptionalNativeModule('ExpoNetwork');
