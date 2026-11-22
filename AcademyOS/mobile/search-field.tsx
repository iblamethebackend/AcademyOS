// Native adaptation of VengeanceUI GooeySearch.
// https://github.com/Ashutoshx7/VengeanceUI/blob/main/public/r/gooey-search.json
import { useEffect, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { AccessibilityInfo, Animated, Platform, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { workspaceTheme as theme } from './workspace-theme';

const bubbleSize = 40;
const fill = theme.subtle;
const ink = theme.ink;

export function SearchField(props: TextInputProps) {
  const input = useRef<TextInput>(null);
  const [progress] = useState(() => new Animated.Value(0));
  const [focused, setFocused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setReducedMotion(value); });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    return () => { active = false; subscription.remove(); };
  }, []);

  useEffect(() => {
    const toValue = focused ? 1 : 0;
    if (reducedMotion) {
      progress.setValue(toValue);
      return;
    }
    const animation = Animated.spring(progress, { toValue, speed: 17, bounciness: 3, useNativeDriver: false });
    animation.start();
    return () => animation.stop();
  }, [focused, progress, reducedMotion]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    function shortcut(event: KeyboardEvent) {
      if (event.key !== '/' || event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input,textarea,select'))) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      input.current?.focus();
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);

  return (
    <View style={[styles.field, focused && styles.focused]}>
      <Animated.View pointerEvents="none" style={[styles.pill, { right: progress.interpolate({ inputRange: [0, 1], outputRange: [0, bubbleSize - 9] }) }]} />
      <Animated.View pointerEvents="none" style={[styles.bubble, { transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [.76, 1] }) }] }]}>
        <Ionicons name="search" size={18} color={ink} accessible={false} />
      </Animated.View>
      <TextInput
        {...props}
        ref={input}
        style={[styles.input, props.style]}
        placeholderTextColor={props.placeholderTextColor ?? theme.muted}
        underlineColorAndroid="transparent"
        onFocus={event => { setFocused(true); props.onFocus?.(event); }}
        onBlur={event => { setFocused(false); props.onBlur?.(event); }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { borderWidth: 1, borderColor: theme.line, borderRadius: 8 },
  focused: { borderColor: theme.accent },
  pill: { position: 'absolute', top: 0, bottom: 0, left: 0, borderRadius: 7, backgroundColor: fill },
  bubble: { position: 'absolute', top: 0, right: 0, width: bubbleSize, height: bubbleSize, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: fill },
  input: { position: 'relative', minWidth: 0, minHeight: bubbleSize, paddingLeft: 16, paddingRight: bubbleSize + 8, fontSize: 16, color: ink, outlineWidth: 0, outlineColor: 'transparent' },
});
