import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import * as Updates from 'expo-updates';
import type { TFunction } from 'i18next';

/** expo-application's module: in every build through expo-auth-session, but not importable from here */
const Application = Platform.OS === 'web'
    ? null
    : requireOptionalNativeModule<{ nativeApplicationVersion: string | null; nativeBuildVersion: string | null }>('ExpoApplication');

/**
 * The installed store build and the over-the-air update running on it, a line each; null on the web. The app config's
 * version won't do for the first: it comes with the update, so it can be ahead of the build.
 */
export const getAppVersionText = (t: TFunction, language: string): string | null => {
    if (!Application) return null;
    const build = t('appUpdate.build', {
        platform: Platform.OS === 'ios' ? 'iOS' : 'Android',
        version: Application.nativeApplicationVersion,
        build: Application.nativeBuildVersion,
    });
    const { isEmbeddedLaunch, createdAt, updateId } = Updates;
    if (isEmbeddedLaunch || !createdAt || !updateId) return `${build}\n${t('appUpdate.noOta')}`;
    const date = createdAt.toLocaleString(language, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    return `${build}\n${t('appUpdate.ota', { date, id: updateId.slice(0, 8) })}`;
};
