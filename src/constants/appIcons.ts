import type { ImageSourcePropType } from 'react-native';
import { HAS_LEAF_NATIVE, HAS_VC56_NATIVE } from '@/constants/nativeFeatures';

/**
 * The app icons to pick from in Settings: `name` is the native one (null = the default icon), the same as
 * ALTERNATE_APP_ICONS in app.config.js; the drawings come from scripts/build_app_icons.py.
 */
export const APP_ICONS: { key: string; name: string | null; thumb: ImageSourcePropType }[] = [
    ...(HAS_LEAF_NATIVE ? [{ key: 'default', name: null, thumb: require('../../assets/app-icons/default-thumb.png') }] : []),
    { key: 'green', name: HAS_LEAF_NATIVE ? 'Green' : null, thumb: require('../../assets/app-icons/green-thumb.png') },
    { key: 'night', name: 'Night', thumb: require('../../assets/app-icons/night-thumb.png') },
    { key: 'paper', name: 'Paper', thumb: require('../../assets/app-icons/paper-thumb.png') },
    { key: 'gold', name: 'Gold', thumb: require('../../assets/app-icons/gold-thumb.png') },
    { key: 'hatem', name: 'Hatem', thumb: require('../../assets/app-icons/hatem-thumb.png') },
    { key: 'mihrab', name: 'Mihrab', thumb: require('../../assets/app-icons/mihrab-thumb.png') },
    { key: 'kandil', name: 'Kandil', thumb: require('../../assets/app-icons/kandil-thumb.png') },
    ...(HAS_VC56_NATIVE ? [
        { key: 'cami', name: 'Cami', thumb: require('../../assets/app-icons/cami-thumb.png') },
        { key: 'hilal', name: 'Hilal', thumb: require('../../assets/app-icons/hilal-thumb.png') },
    ] : []),
];
