import 'dotenv/config';
import { withGradleProperties, withAppBuildGradle, withAndroidManifest, withDangerousMod } from '@expo/config-plugins';
import fs from 'fs';
import path from 'path';

function withReleaseSigningConfig(config) {
    config = withGradleProperties(config, (c) => {
        const storeFile = process.env.MYAPP_RELEASE_STORE_FILE || 'kuran360-release.keystore';
        const keystoreProps = [
            { type: 'property', key: 'MYAPP_RELEASE_STORE_FILE', value: `../../${storeFile}` },
            { type: 'property', key: 'MYAPP_RELEASE_KEY_ALIAS', value: process.env.MYAPP_RELEASE_KEY_ALIAS || '' },
            { type: 'property', key: 'MYAPP_RELEASE_STORE_PASSWORD', value: process.env.MYAPP_RELEASE_STORE_PASSWORD || '' },
            { type: 'property', key: 'MYAPP_RELEASE_KEY_PASSWORD', value: process.env.MYAPP_RELEASE_KEY_PASSWORD || '' },
        ];
        for (const prop of keystoreProps) {
            const idx = c.modResults.findIndex(p => p.type === 'property' && p.key === prop.key);
            if (idx >= 0) {
                c.modResults[idx].value = prop.value;
            } else {
                c.modResults.push(prop);
            }
        }
        return c;
    });

    config = withAppBuildGradle(config, (c) => {
        let contents = c.modResults.contents;
        if (!contents.includes('signingConfigs.release')) {
            contents = contents.replace(
                /(signingConfigs\s*\{[\s\S]*?debug\s*\{[\s\S]*?\})(\s*\n\s*\})/,
                '$1\n        release {\n            storeFile file(MYAPP_RELEASE_STORE_FILE)\n            storePassword MYAPP_RELEASE_STORE_PASSWORD\n            keyAlias MYAPP_RELEASE_KEY_ALIAS\n            keyPassword MYAPP_RELEASE_KEY_PASSWORD\n        }$2'
            );
            contents = contents.replace(
                /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/,
                '$1signingConfig signingConfigs.release'
            );
        }
        c.modResults.contents = contents;
        return c;
    });

    return config;
}

// The portrait lock (orientation: "portrait") makes Play treat android.hardware.screen.portrait as
// required, and it blocks the release since that hides the app from desktops, XR headsets and some
// tablets. Declared optional, the app still opens in portrait wherever it's installed.
function withOptionalPortraitScreen(config) {
    return withAndroidManifest(config, (c) => {
        const manifest = c.modResults.manifest;
        const features = (manifest['uses-feature'] ||= []);
        const name = 'android.hardware.screen.portrait';
        const existing = features.find(f => f.$['android:name'] === name);
        if (existing) existing.$['android:required'] = 'false';
        else features.push({ $: { 'android:name': name, 'android:required': 'false' } });
        return c;
    });
}

// ONNX Runtime pods for the speech module on iOS: Microsoft's pods are gone (download.onnxruntime.ai serves no
// archives any more), so the Podfile points at the copies in third_party/onnxruntime-ios (README.md there)
function withOnnxRuntimePods(config) {
    return withDangerousMod(config, ['ios', (c) => {
        const podfile = path.join(c.modRequest.platformProjectRoot, 'Podfile');
        let contents = fs.readFileSync(podfile, 'utf8');
        if (!contents.includes("pod 'onnxruntime-c'")) {
            const dir = '../third_party/onnxruntime-ios';
            const pods = [
                `  pod 'onnxruntime-c', :podspec => '${dir}/onnxruntime-c.podspec'`,
                `  pod 'onnxruntime-objc', :path => '${dir}/onnxruntime-objc'`,
            ].join('\n');
            contents = contents.replace(/(\n\s*use_expo_modules!)/, `\n${pods}$1`);
            if (!contents.includes("pod 'onnxruntime-c'")) throw new Error('withOnnxRuntimePods: use_expo_modules! not found in the Podfile');
            fs.writeFileSync(podfile, contents);
        }
        return c;
    }]);
}

// R8 shrinking and obfuscation for release builds: Google Play flags apps whose DEX code is barely optimized
function withReleaseMinify(config) {
    return withGradleProperties(config, (c) => {
        const props = [
            { type: 'property', key: 'android.enableMinifyInReleaseBuilds', value: 'true' },
            { type: 'property', key: 'android.enableShrinkResourcesInReleaseBuilds', value: 'true' },
            // The default 512 MB of metaspace runs out in KSP once expo-updates is in the build
            { type: 'property', key: 'org.gradle.jvmargs', value: '-Xmx4096m -XX:MaxMetaspaceSize=1536m' },
        ];
        for (const prop of props) {
            const idx = c.modResults.findIndex(p => p.type === 'property' && p.key === prop.key);
            if (idx >= 0) {
                c.modResults[idx].value = prop.value;
            } else {
                c.modResults.push(prop);
            }
        }
        return c;
    });
}

// APP_VARIANT=dev builds a separate "Kuran360 Dev" app (scripts/run_android_dev.sh) that installs next to
// the Play Store one, so native changes can be tried on a phone without replacing it
const IS_DEV_VARIANT = process.env.APP_VARIANT === 'dev';

// Alternate app icons: [native name, file in assets/app-icons, adaptive icon background]
const ALTERNATE_APP_ICONS = [
    ["Green", "green", "#10422C"],
    ["Night", "night", "#0E1512"],
    ["Paper", "paper", "#F3F5EF"],
    ["Gold", "gold", "#C29A48"],
    ["Hatem", "hatem", "#1E4A38"],
    ["Mihrab", "mihrab", "#0E1512"],
    ["Kandil", "kandil", "#101A30"],
    ["Cami", "cami", "#0F3B3A"],
    ["Hilal", "hilal", "#10422C"],
];

export default ({ config }) => ({
    ...config,
    name: IS_DEV_VARIANT ? "Kuran360 Dev" : "Kuran360",
    owner: "msarinc",
    slug: "kuran360",
    version: "1.6.0",
    orientation: "portrait",
    // Over-the-air JS updates from our own server (scripts/publish_ota.mjs, docs/ota-updates.md). The fingerprint
    // runtime version changes with every native change, so an update only reaches binaries built from the same native code
    runtimeVersion: { policy: "fingerprint" },
    updates: {
        enabled: !IS_DEV_VARIANT,
        url: "https://kuran360.com/ota/manifest",
        checkAutomatically: "ON_LOAD",
        // Start with what is on the phone; a new update downloads in the background and runs from the next launch
        fallbackToCacheTimeout: 0,
    },
    icon: "./assets/app-icons/default.png",
    userInterfaceStyle: "automatic",
    // The reversed iOS client ID lets Google sign-in redirect back to the app on iOS
    scheme: [process.env.APP_SCHEME || "kuran360", process.env.EXPO_PUBLIC_GOOGLE_IOS_REVERSED_CLIENT_ID].filter(Boolean),
    splash: {
        image: "./public/favicon.png",
        resizeMode: "contain",
        backgroundColor: "#1E4A38"
    },
    assetBundlePatterns: [
        "**/*"
    ],
    ios: {
        bundleIdentifier: "com.kuran360",
        // iPhone layout only for now; on iPad it runs in iPhone mode (no iPad screenshots or multitasking orientations needed)
        supportsTablet: false,
        usesAppleSignIn: true,
        entitlements: {
            // Shared with the home screen widgets (targets/PrayerWidgets), which read the times and verses from it
            "com.apple.security.application-groups": ["group.com.kuran360"],
            // Prayer alerts still show during Focus (interruptionLevel timeSensitive in modules/prayer-notification/ios)
            "com.apple.developer.usernotifications.time-sensitive": true,
        },
        infoPlist: {
            CFBundleDevelopmentRegion: "tr",
            CFBundleAllowMixedLocalizations: true,
            // Only HTTPS via the system stack: exempt, so App Store Connect skips the export compliance question
            ITSAppUsesNonExemptEncryption: false,
            // The prayer countdown Live Activity (modules/prayer-notification/ios/PrayerLiveActivity.swift)
            NSSupportsLiveActivities: true,
            // Recitations keep playing with the screen locked (src/services/audioMode.ts)
            // and tawaf laps are counted with the screen off (modules/tawaf-tracker)
            UIBackgroundModes: ["audio", "location"],
            // English texts are in src/locales/native/en.json (see `locales` below)
            NSLocationWhenInUseUsageDescription: "Bulunduğun yerin namaz vakitlerini, kıble yönünü ve yakındaki cami ve şadırvanları göstermek, tavaf ve sa'yde şavtları saymak için konumun kullanılır.",
            NSLocationAlwaysAndWhenInUseUsageDescription: "Bulunduğun yerin namaz vakitlerini, kıble yönünü ve yakındaki cami ve şadırvanları göstermek, tavaf ve sa'yde şavtları saymak için konumun kullanılır.",
            NSMicrophoneUsageDescription: "Okuduğun ayeti tanımak ve zikirleri sesle saymak için mikrofon kullanılır.",
            NSMotionUsageDescription: "Hata bildirmek için telefonu sallamayı algılamak ve tavaf ve sa'yde şavtları saymak için hareket sensörü kullanılır.",
            NSPhotoLibraryAddUsageDescription: "Paylaştığın ayet görsellerini fotoğraflarına kaydetmek için kullanılır.",
        },
        // Required-reason APIs used by React Native, AsyncStorage and the Expo modules
        privacyManifests: {
            NSPrivacyAccessedAPITypes: [
                { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryUserDefaults", NSPrivacyAccessedAPITypeReasons: ["CA92.1"] },
                { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryFileTimestamp", NSPrivacyAccessedAPITypeReasons: ["C617.1"] },
                { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategorySystemBootTime", NSPrivacyAccessedAPITypeReasons: ["35F9.1"] },
                { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryDiskSpace", NSPrivacyAccessedAPITypeReasons: ["E174.1"] },
            ],
        },
    },
    // Localized iOS permission texts (InfoPlist.strings). They sit under an "ios" key in the files, so
    // Android gets no strings.xml from them (release lint rejects translations without a default)
    locales: {
        tr: "./src/locales/native/tr.json",
        en: "./src/locales/native/en.json",
    },
    android: {
        adaptiveIcon: {
            foregroundImage: "./assets/app-icons/default-foreground.png",
            backgroundColor: "#1E4A38"
        },
        package: IS_DEV_VARIANT ? "com.kuran360.dev" : "com.kuran360",
        softwareKeyboardLayoutMode: "pan",
        // expo-sensors declares this for its pedometer; shake detection only uses the accelerometer,
        // and Google Play treats apps holding it as health apps
        blockedPermissions: ["android.permission.ACTIVITY_RECOGNITION"]
    },
    web: {
        favicon: "./public/favicon.png",
        name: "Kuran360",
        shortName: "Kuran360",
        lang: "tr",
        scope: "/",
        themeColor: "#2E7D32",
        backgroundColor: "#2E7D32",
        startUrl: "/",
        display: "standalone",
        orientation: "portrait",
        dir: "auto",
        preferRelatedApplications: false,
        description: "Quran reading and listening application",
        bundler: "metro",
        config: {
            firebase: {
                apiKey: process.env.FIREBASE_API_KEY,
                authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
                projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
                storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
                messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
                appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
            }
        }
    },
    plugins: [
        "expo-asset",
        "expo-apple-authentication",
        // The home screen widgets' WidgetKit extension, from targets/PrayerWidgets
        "@bacons/apple-targets",
        withReleaseSigningConfig,
        withReleaseMinify,
        withOptionalPortraitScreen,
        withOnnxRuntimePods,
        // The icons picked in Settings > App icon (APP_ICONS in src/constants/appIcons.ts), drawn by scripts/build_app_icons.py
        ["expo-alternate-app-icons", ALTERNATE_APP_ICONS.map(([name, file, backgroundColor]) => ({
            name,
            ios: `./assets/app-icons/${file}.png`,
            android: { foregroundImage: `./assets/app-icons/${file}-foreground.png`, backgroundColor },
        }))]
    ],
    extra: {
        ...(config?.extra || {}),
        eas: {
            projectId: "8030feab-d680-42d0-b3be-b4b69a4af9c0"
        },
        firebase: {
            apiKey: process.env.FIREBASE_API_KEY,
            authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
            projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
            storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
            messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
            appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
            measurementId: process.env.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID,
        },
        google: {
            expoClientId: process.env.EXPO_PUBLIC_GOOGLE_EXPO_CLIENT_ID,
            iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
            androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
            webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
        }
    }
});
