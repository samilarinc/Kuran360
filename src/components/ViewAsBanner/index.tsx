import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Eye, X } from 'lucide-react-native';
import { Badge } from '@/components/Badge';
import { useViewAs } from '@/contexts/ViewAsContext';
import { useTheme } from '@/contexts/ThemeContext';

/** Admin only: floats over every screen while viewing another user; tapping it ends the view */
export const ViewAsBanner: React.FC = () => {
    const { t } = useTranslation();
    const { theme } = useTheme();
    const { viewAs, stopViewAs } = useViewAs();
    const insets = useSafeAreaInsets();
    if (!viewAs) return null;

    return (
        <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + 4 }]}>
            <TouchableOpacity onPress={stopViewAs} accessibilityRole="button" accessibilityLabel={t('viewAs.exit')}>
                <Badge
                    label={t('viewAs.banner', { name: viewAs.name })}
                    icon={<Eye size={14} color="#fff" />}
                    color={theme.accent}
                    shape="pill"
                    size="small"
                    style={styles.badge}
                />
                <View style={styles.close}><X size={12} color="#fff" /></View>
            </TouchableOpacity>
        </View>
    );
};

const styles = StyleSheet.create({
    wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 1000, elevation: 1000 },
    badge: { paddingRight: 24 },
    close: { position: 'absolute', right: 8, top: 0, bottom: 0, justifyContent: 'center' },
});
