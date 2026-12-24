import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import i18n from '@/i18n';
import { forgetViewAs, isViewAsActive, restartApp } from '@/services/viewAsMode';
import { FONT_SIZES, LIGHT_COLORS, RADIUS, SPACING } from '@/theme';

/**
 * Catches a crash while drawing anything below it and offers a restart instead of a closed app or a blank page. It
 * sits outside the providers, so it has no theme. A viewed user's broken data would crash every start, so the view is
 * dropped.
 */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    componentDidCatch(error: Error) {
        console.error('Screen crashed:', error);
        if (isViewAsActive()) forgetViewAs().catch(() => { });
    }

    render() {
        if (!this.state.failed) return this.props.children;
        return (
            <View style={styles.page}>
                <Text style={styles.text}>{i18n.t('errorBoundary.message')}</Text>
                <TouchableOpacity style={styles.button} onPress={restartApp} accessibilityRole="button">
                    <Text style={styles.buttonText}>{i18n.t('errorBoundary.restart')}</Text>
                </TouchableOpacity>
            </View>
        );
    }
}

const styles = StyleSheet.create({
    page: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: SPACING.lg, padding: SPACING.lg, backgroundColor: LIGHT_COLORS.background },
    text: { fontSize: FONT_SIZES.large, textAlign: 'center', color: LIGHT_COLORS.text },
    button: { minHeight: 48, justifyContent: 'center', paddingHorizontal: SPACING.lg, borderRadius: RADIUS.lg, backgroundColor: LIGHT_COLORS.primary },
    buttonText: { fontSize: FONT_SIZES.medium, fontWeight: '600', color: LIGHT_COLORS.headerText },
});
