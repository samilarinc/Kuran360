import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fontSize, s } from '../theme';
import Focusable from './Focusable';

export interface MenuItem { key: string; label: string }

interface Props {
  items: MenuItem[];
  active: string;
  onSelect: (key: string) => void;
  /** Always-visible lines at the bottom (the prayer countdowns) */
  footer?: { label: string; value: string }[];
}

export default function SideMenu({ items, active, onSelect, footer }: Props) {
  return (
    <View style={styles.menu}>
      {items.map(item => (
        <Focusable
          key={item.key}
          hasTVPreferredFocus={item.key === active}
          onFocus={() => onSelect(item.key)}
          style={[styles.item, item.key === active && styles.active]}>
          <Text style={styles.label}>{item.label}</Text>
        </Focusable>
      ))}
      <View style={styles.footer}>
        {footer?.map(line => (
          <View key={line.label}>
            <Text style={styles.footerLabel}>{line.label}</Text>
            <Text style={styles.footerValue}>{line.value}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  menu: { width: s(380), paddingVertical: s(80), paddingHorizontal: s(32), backgroundColor: colors.surface, gap: s(12) },
  item: { paddingVertical: s(20), paddingHorizontal: s(28) },
  active: { backgroundColor: colors.surfaceFocused },
  footer: { marginTop: 'auto', gap: s(16), paddingHorizontal: s(28) },
  footerLabel: { color: colors.textMuted, fontSize: fontSize.caption },
  footerValue: { color: colors.accent, fontSize: s(52), fontWeight: '300' },
  label: { color: colors.text, fontSize: fontSize.menu },
});
