import React from 'react';
import { Pressable, PressableProps, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { colors, s } from '../theme';

interface Props extends Omit<PressableProps, 'style' | 'children'> {
  style?: StyleProp<ViewStyle>;
  focusedStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode | ((focused: boolean) => React.ReactNode);
}

/** Remote-focusable wrapper: shows the focus ring and a slight zoom, the base for every TV control */
export default function Focusable({ style, focusedStyle, children, onFocus, onBlur, ...rest }: Props) {
  const [focused, setFocused] = React.useState(false);
  return (
    <Pressable
      {...rest}
      onFocus={e => { setFocused(true); onFocus?.(e); }}
      onBlur={e => { setFocused(false); onBlur?.(e); }}
      style={[styles.base, style, focused && styles.focused, focused && focusedStyle]}>
      {typeof children === 'function' ? children(focused) : <View>{children}</View>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { borderWidth: s(3), borderColor: 'transparent', borderRadius: s(16) },
  focused: { borderColor: colors.accent, backgroundColor: colors.surfaceFocused, transform: [{ scale: 1.04 }] },
});
