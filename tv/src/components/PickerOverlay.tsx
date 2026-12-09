import React from 'react';
import { BackHandler, StyleSheet, Text, TVFocusGuideView, View } from 'react-native';
import { colors, fontSize, s } from '../theme';

interface Props {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

/** Full-screen layer over the current screen; the remote's back key closes it */
export default function PickerOverlay({ title, onClose, children }: Props) {
  React.useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    return () => sub.remove();
  }, [onClose]);
  return (
    // The screen behind stays focusable; the trap keeps the remote from leaving the list at its ends
    <View style={styles.overlay}>
      <TVFocusGuideView style={styles.guide} trapFocusUp trapFocusDown trapFocusLeft trapFocusRight>
        <Text style={styles.title}>{title}</Text>
        <View style={styles.body}>{children}</View>
      </TVFocusGuideView>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.bg, padding: s(64), zIndex: 10 },
  guide: { flex: 1 },
  title: { color: colors.accent, fontSize: fontSize.title, marginBottom: s(32) },
  body: { flex: 1 },
});
