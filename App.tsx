import React, { useEffect, useMemo, useState } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { installLogBuffer } from './src/services/logBuffer';
import { restoreLanguage } from './src/i18n';
import { useFonts } from 'expo-font';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider as MsarincThemeProvider } from '@msarinc/ui';
import { AppNavigator } from './src/navigation/AppNavigator';
import { SettingsProvider } from './src/contexts/SettingsContext';
import { AuthProvider } from './src/contexts/AuthContext';
import { UserDataProvider } from './src/contexts/UserDataContext';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { applyPendingWipe } from './src/services/deviceAccount';
import { initWelcome } from './src/services/welcome';
import { loadGuides } from './src/services/guide';
import { ViewAsBanner } from './src/components/ViewAsBanner';
import { initViewAsMode, isViewAsActive } from './src/services/viewAsMode';
import { ThemeProvider } from './src/contexts/ThemeContext';
import { DataAvailabilityProvider } from './src/contexts/DataAvailabilityContext';
import { AudioProvider } from './src/contexts/AudioContext';
import { BugReportProvider } from './src/contexts/BugReportContext';
import { MyVersesSheetProvider } from './src/contexts/MyVersesSheetContext';
import { RepeatSheetProvider } from './src/contexts/RepeatSheetContext';
import { StatusBarManager } from './src/components/StatusBarManager';
import { ThemeSyncBridge } from './src/components/ThemeSyncBridge';
import { PrayerTimesSync } from './src/components/PrayerTimesSync';
import { AndroidAutoSync } from './src/components/AndroidAutoSync';
import { OfflineAudioSync } from './src/components/OfflineAudioSync';
import { VerseTileSync } from './src/components/VerseTileSync';
import { IhramNotificationSync } from './src/components/IhramNotificationSync';
import { LIGHT_COLORS as COLORS, LIBRARY_PALETTES } from './src/theme';
import { hasAnyData } from './src/data/quranData';
import { BUNDLED_FONTS } from './src/constants/fonts';
import { Platform } from 'react-native';
import { configureAudioMode } from './src/services/audioMode';
import { deleteWhisperFiles } from './src/services/verseModels';
import { onAnyTouchEnd } from './src/utils/wordCard';
import { DialogHost, installWebAlert } from './src/components/AppDialog';

// Alert.alert does nothing on React Native Web: point it at the in-app dialog
installWebAlert();

const ROOT_STYLE = { flex: 1 };

installLogBuffer();

const queryClient = new QueryClient();

const App: React.FC = () => {
  const [isAppReady, setIsAppReady] = useState(false);
  const [isDataAvailable, setIsDataAvailable] = useState(false);
  const [fontsLoaded] = useFonts(BUNDLED_FONTS);
  const dataAvailability = useMemo(
    () => ({
      isDataAvailable,
      refreshDataAvailability: async () => setIsDataAvailable(await hasAnyData()),
    }),
    [isDataAvailable],
  );

  useEffect(() => {
    const checkDataAvailability = async () => {
      try {
        await initWelcome();
        await loadGuides();
        // What the last account left on the device goes before anything reads it
        await applyPendingWipe();
        // Before any provider reads the device's data: an admin viewing as someone else must not see or change their own
        await initViewAsMode();
        await restoreLanguage();
        const available = await hasAnyData();
        setIsDataAvailable(available);
        setIsAppReady(true);
      } catch (error) {
        console.error('Error checking data availability:', error);
        setIsDataAvailable(false);
        setIsAppReady(true);
      }
    };

    void checkDataAvailability();
    void configureAudioMode();
    void deleteWhisperFiles();
  }, []);

  // Web-only: first title, favicon, manifest and analytics (AppNavigator then titles each screen)
  useEffect(() => {
    if (Platform.OS === 'web') {
      const win: any = (globalThis as any).window;
      const doc: any = (globalThis as any).document;
      try {
        if (doc) doc.title = 'Kuran360';
        // Ensure favicon is set to public/favicon.png (dev/runtime safeguard)
        if (doc) {
          const ensureFavicon = () => {
            try {
              const linkId = 'app-favicon';
              let link: any = doc.querySelector("link[rel='icon']") || doc.getElementById(linkId);
              const href = '/favicon.png'; // served from public/
              if (!link) {
                link = doc.createElement('link');
                link.rel = 'icon';
                link.id = linkId;
                link.type = 'image/png';
                doc.head && doc.head.appendChild(link);
              }
              if (link && link.href !== href) {
                link.href = href;
              }
            } catch { }
          };
          ensureFavicon();

          // Slim rounded scrollbar in a neutral tone that suits both themes; gilded on hover
          try {
            if (!doc.getElementById('app-scrollbar')) {
              const style = doc.createElement('style');
              style.id = 'app-scrollbar';
              // !important: react-native-web hides the bar on lists with showsVerticalScrollIndicator={false}
              style.textContent = `
                * { scrollbar-width: thin !important; scrollbar-color: rgba(140,140,140,0.5) transparent !important; }
                *::-webkit-scrollbar { display: block !important; width: 8px !important; height: 8px !important; }
                *::-webkit-scrollbar-track { background: transparent !important; }
                *::-webkit-scrollbar-thumb { background: rgba(140,140,140,0.45) !important; border-radius: 8px; border: 2px solid transparent; background-clip: content-box; }
                *::-webkit-scrollbar-thumb:hover { background: rgba(184,145,63,0.8) !important; background-clip: content-box; }
              `;
              doc.head && doc.head.appendChild(style);
            }
          } catch { }

          // The browser's focus ring draws a box inside the app's own fields; a gilded caret marks the focused one.
          // :where keeps the rule weaker than a component's own outline
          try {
            if (!doc.getElementById('app-text-fields')) {
              const style = doc.createElement('style');
              style.id = 'app-text-fields';
              style.textContent = `
                :where(textarea, input:not([type=checkbox], [type=radio], [type=range])) { outline: none; caret-color: rgb(184,145,63); }
              `;
              doc.head && doc.head.appendChild(style);
            }
          } catch { }

          // Add PWA manifest
          try {
            const manifestLinkId = 'pwa-manifest';
            if (!doc.getElementById(manifestLinkId)) {
              const manifestLink = doc.createElement('link');
              manifestLink.id = manifestLinkId;
              manifestLink.rel = 'manifest';
              manifestLink.href = '/manifest.json';
              doc.head && doc.head.appendChild(manifestLink);

              // Add theme-color meta tag
              const themeColorMeta = doc.createElement('meta');
              themeColorMeta.name = 'theme-color';
              themeColorMeta.content = '#2E7D32';
              doc.head && doc.head.appendChild(themeColorMeta);

              // Add apple-mobile-web-app-capable
              const appleMeta = doc.createElement('meta');
              appleMeta.name = 'apple-mobile-web-app-capable';
              appleMeta.content = 'yes';
              doc.head && doc.head.appendChild(appleMeta);
            }
          } catch { }

          // Register Service Worker for PWA (production only — in dev this makes
          // Metro's fresh bundles invisible behind the SW's cache-first fetch handler)
          try {
            const nav = (win as any).navigator;
            if (nav && 'serviceWorker' in nav && !__DEV__) {
              const register = () => {
                nav.serviceWorker
                  .register('/service-worker.js')
                  .then((registration: any) => {
                    console.log('SW registered:', registration);
                    
                    // Check for updates
                    registration.addEventListener('updatefound', () => {
                      const newWorker = registration.installing;
                      newWorker.addEventListener('statechange', () => {
                        if (newWorker.state === 'installed' && nav.serviceWorker.controller) {
                          console.log('New content available; please refresh.');
                          if ((win as any).confirm('Yeni sürüm mevcut! Güncellemek için Tamam\'a tıklayın.')) {
                            newWorker.postMessage({ type: 'SKIP_WAITING' });
                            (win as any).location.reload();
                          }
                        }
                      });
                    });
                  })
                  .catch((error: any) => {
                    console.log('SW registration failed:', error);
                  });

                // Reload page when a new service worker takes over from an older one. On the first visit there is none:
                // the page is already up to date, and a reload would cut off what the visitor is doing
                const replacing = !!nav.serviceWorker.controller;
                let refreshing = false;
                nav.serviceWorker.addEventListener('controllerchange', () => {
                  // A reload would also cut off the desktop app's sign-in
                  if (!replacing || refreshing || (win as any).location.pathname === '/masaustu-giris') return;
                  refreshing = true;
                  (win as any).location.reload();
                });
              };
              // On a fast connection the page has finished loading before the app gets here
              if (doc.readyState === 'complete') register();
              else (win as any).addEventListener('load', register);
            }
          } catch { }

          // Add Google Analytics
          try {
            if (!doc.querySelector('script[src*="gtag/js"]')) {
              // Add gtag script
              const gtagScript = doc.createElement('script');
              gtagScript.async = true;
              gtagScript.src = 'https://www.googletagmanager.com/gtag/js?id=G-T2MCJ8GGYZ';
              doc.head && doc.head.appendChild(gtagScript);

              // Add gtag configuration
              const configScript = doc.createElement('script');
              configScript.innerHTML = `
                window.dataLayer = window.dataLayer || [];
                function gtag(){dataLayer.push(arguments);}
                gtag('js', new Date());
                gtag('config', 'G-T2MCJ8GGYZ');
              `;
              doc.head && doc.head.appendChild(configScript);
            }
          } catch { }
        }
      } catch { }
    }
  }, []);

  if (!isAppReady || !fontsLoaded) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.primary }}>
        <ActivityIndicator size="large" color="#ffffff" />
      </View>
    );
  }

  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <UserDataProvider>
              <SettingsProvider>
                <MsarincThemeProvider palettes={LIBRARY_PALETTES}>
                  <ThemeSyncBridge />
                  {/* Notifications, widgets and the car belong to this device's owner: left alone while viewing as someone else */}
                  {!isViewAsActive() && <PrayerTimesSync />}
                  {!isViewAsActive() && <AndroidAutoSync />}
                  {!isViewAsActive() && <OfflineAudioSync />}
                  {!isViewAsActive() && <IhramNotificationSync />}
                  {!isViewAsActive() && <VerseTileSync />}
                  <ThemeProvider>
                    <AudioProvider>
                      <StatusBarManager />
                      <RepeatSheetProvider>
                        <MyVersesSheetProvider>
                          <BugReportProvider>
                            <DataAvailabilityProvider value={dataAvailability}>
                              {/* Every touch ends here too: a tap outside an open word card closes it */}
                              <View style={ROOT_STYLE} onTouchEnd={onAnyTouchEnd}>
                                <ViewAsBanner />
                                <AppNavigator isDataAvailable={isDataAvailable} />
                              </View>
                              <DialogHost />
                            </DataAvailabilityProvider>
                          </BugReportProvider>
                        </MyVersesSheetProvider>
                      </RepeatSheetProvider>
                    </AudioProvider>
                  </ThemeProvider>
                </MsarincThemeProvider>
              </SettingsProvider>
            </UserDataProvider>
          </AuthProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
  );
};

export default App;
