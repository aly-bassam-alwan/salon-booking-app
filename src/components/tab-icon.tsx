import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import type { ColorValue } from 'react-native';

/** Tab bar icon: an SF Symbol on iOS, a Material Symbol on Android and web. */
export function tabIcon(ios: SFSymbol, android: AndroidSymbol) {
  function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return (
      <SymbolView
        name={{ ios, android, web: android }}
        tintColor={color}
        size={size}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
    );
  }
  return TabIcon;
}
