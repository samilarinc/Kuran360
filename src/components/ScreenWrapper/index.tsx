import React, { ReactNode, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlobalAudioBar } from '../GlobalAudioBar';
import { useTheme } from '@/contexts/ThemeContext';
import { StatusAreaProvider } from '@/contexts/StatusAreaContext';
import { AudioControlsProvider } from '@/contexts/AudioControlsContext';

interface ScreenWrapperProps {
    children: ReactNode;
    // Rendered on top of the screen, above the audio bar (e.g. floating buttons)
    overlay?: ReactNode;
}

/**
 * Android 15+ draws the app behind the status and navigation bars (edge-to-edge), so every screen
 * is inset here: the status bar area takes the header color (StatusBarManager picks icon colors for it), the navigation bar area the page's.
 */
export const ScreenWrapper: React.FC<ScreenWrapperProps> = ({ children, overlay }) => {
    const { theme, common } = useTheme();
    const insets = useSafeAreaInsets();
    // A screen's header can blend with its own background (AppHeader backgroundColor)
    const [headerColor, setHeaderColor] = useState<string | null>(null);

    return (
        <AudioControlsProvider>
            <View style={[common.flex1, { paddingBottom: insets.bottom, backgroundColor: theme.background }]}>
                <View style={{ height: insets.top, backgroundColor: headerColor ?? theme.headerBackground }} />
                <View style={common.flex1}>
                    <StatusAreaProvider setColor={setHeaderColor}>{children}</StatusAreaProvider>
                    {overlay}
                </View>
                <GlobalAudioBar />
            </View>
        </AudioControlsProvider>
    );
};
