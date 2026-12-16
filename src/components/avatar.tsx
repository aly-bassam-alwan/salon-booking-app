import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

/** "Omar Haddad" -> "OH"; at most two letters, "?" for a blank name. */
export function initials(name: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join('');
  return letters || '?';
}

/**
 * A round photo, or the person's initials on a tinted circle when there's no
 * photo. Decorative: the card around it carries the accessible name.
 */
export function Avatar({
  name,
  photoUrl,
  size = 56,
  label,
}: {
  name: string;
  photoUrl?: string | null;
  size?: number;
  /** Text instead of initials (e.g. a symbol for "any barber"). */
  label?: string;
}) {
  const theme = useTheme();
  const round = { width: size, height: size, borderRadius: size / 2 };

  if (photoUrl) {
    return (
      <Image
        testID={`avatar-photo-${name}`}
        source={{ uri: photoUrl }}
        style={[round, { backgroundColor: theme.backgroundSelected }]}
        contentFit="cover"
        transition={150}
        accessible={false}
      />
    );
  }
  return (
    <View
      style={[styles.placeholder, round, { backgroundColor: theme.backgroundSelected }]}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <ThemedText
        testID={`avatar-initials-${name}`}
        type="smallBold"
        style={{ color: theme.primary, fontSize: size * 0.36, lineHeight: size * 0.46 }}
        maxFontSizeMultiplier={1.2}
      >
        {label ?? initials(name)}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: { alignItems: 'center', justifyContent: 'center' },
});
