import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * A top-aligned scrolling screen. Give `title` for screens without a native
 * header (tab roots); inside a Stack with a header, leave it out.
 * `footer` stays pinned at the bottom (e.g. a "Next" button).
 */
export function Screen({
  title,
  subtitle,
  children,
  footer,
  refreshing,
  onRefresh,
  scroll = true,
}: {
  title?: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  scroll?: boolean;
}) {
  const theme = useTheme();
  const body = (
    <View style={styles.content}>
      {title ? (
        <ThemedText type="subtitle" accessibilityRole="header">
          {title}
        </ThemedText>
      ) : null}
      {subtitle ? <ThemedText themeColor="textSecondary">{subtitle}</ThemedText> : null}
      {children}
    </View>
  );
  return (
    <ThemedView style={styles.flex}>
      <SafeAreaView style={styles.flex} edges={title ? ['top'] : []}>
        {scroll ? (
          <ScrollView
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              onRefresh ? (
                <RefreshControl
                  refreshing={refreshing ?? false}
                  onRefresh={onRefresh}
                  tintColor={theme.textSecondary}
                />
              ) : undefined
            }
          >
            {body}
          </ScrollView>
        ) : (
          <View style={[styles.scroll, styles.flex]}>{body}</View>
        )}
        {footer ? (
          <View
            style={[
              styles.footer,
              { borderTopColor: theme.border, backgroundColor: theme.background },
            ]}
          >
            <View style={styles.footerInner}>{footer}</View>
          </View>
        ) : null}
      </SafeAreaView>
    </ThemedView>
  );
}

/** A tappable (or static) rounded surface. */
export function Card({
  children,
  onPress,
  selected = false,
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
  accessibilityRole,
  style,
  testID,
}: {
  children: ReactNode;
  onPress?: () => void;
  selected?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityRole?: 'button' | 'checkbox' | 'radio';
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const theme = useTheme();
  const surface = [
    styles.card,
    {
      backgroundColor: selected ? theme.backgroundSelected : theme.backgroundElement,
      borderColor: selected ? theme.primary : 'transparent',
    },
    style,
  ];
  if (!onPress) {
    return (
      <View style={surface} testID={testID}>
        {children}
      </View>
    );
  }
  const role = accessibilityRole ?? 'button';
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={
        role === 'checkbox'
          ? { checked: selected, disabled }
          : role === 'radio'
            ? { selected, disabled }
            : { disabled }
      }
      style={({ pressed }) => [surface, (pressed || disabled) && styles.dimmed]}
    >
      {children}
    </Pressable>
  );
}

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  const theme = useTheme();
  return (
    <View style={styles.state} accessibilityLabel={label} accessibilityRole="progressbar">
      <ActivityIndicator color={theme.textSecondary} />
      <ThemedText themeColor="textSecondary">{label}</ThemedText>
    </View>
  );
}

export function ErrorState({
  message = 'Something went wrong. Check your connection and try again.',
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.state} accessibilityRole="alert">
      <ThemedText style={{ color: theme.danger, textAlign: 'center' }}>{message}</ThemedText>
      {onRetry ? <Button title="Try again" variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}

export function EmptyState({
  title,
  message,
  children,
}: {
  title: string;
  message?: string;
  children?: ReactNode;
}) {
  return (
    <View style={styles.state}>
      <ThemedText type="smallBold" style={styles.center}>
        {title}
      </ThemedText>
      {message ? (
        <ThemedText themeColor="textSecondary" style={styles.center}>
          {message}
        </ThemedText>
      ) : null}
      {children}
    </View>
  );
}

export type BadgeTone = 'neutral' | 'success' | 'danger' | 'info';

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: BadgeTone }) {
  const theme = useTheme();
  const color =
    tone === 'success'
      ? theme.success
      : tone === 'danger'
        ? theme.danger
        : tone === 'info'
          ? theme.primary
          : theme.textSecondary;
  return (
    <View style={[styles.badge, { borderColor: color }]}>
      <ThemedText type="small" style={{ color }}>
        {label}
      </ThemedText>
    </View>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const theme = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      style={[styles.segments, { backgroundColor: theme.backgroundElement }]}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={option.label}
            onPress={() => onChange(option.value)}
            style={[styles.segment, active && { backgroundColor: theme.background }]}
          >
            <ThemedText type="smallBold" themeColor={active ? 'text' : 'textSecondary'}>
              {option.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A label/value line in a summary. */
export function InfoRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <View style={styles.infoRow}>
      <ThemedText themeColor="textSecondary" style={styles.infoLabel}>
        {label}
      </ThemedText>
      {typeof value === 'string' ? (
        <ThemedText style={styles.infoValue}>{value}</ThemedText>
      ) : (
        <View style={styles.infoValueBox}>{value}</View>
      )}
    </View>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <ThemedText type="smallBold" themeColor="textSecondary" accessibilityRole="header">
      {children}
    </ThemedText>
  );
}

/** A labelled on/off switch. */
export function ToggleRow({
  label,
  value,
  onValueChange,
  disabled,
}: {
  label: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.toggleRow}>
      <ThemedText style={styles.flex}>{label}</ThemedText>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
      />
    </View>
  );
}

/** A small pill button (e.g. a time slot or a choice chip). */
export function Chip({
  label,
  selected = false,
  disabled = false,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? theme.primary : theme.backgroundElement,
          borderColor: selected ? theme.primary : theme.border,
        },
        (pressed || disabled) && styles.dimmed,
      ]}
    >
      <ThemedText
        type="smallBold"
        style={{ color: selected ? theme.onPrimary : disabled ? theme.textSecondary : theme.text }}
      >
        {label}
      </ThemedText>
    </Pressable>
  );
}

export const layout = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  gap: { gap: Spacing.two },
  flex: { flex: 1 },
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  scroll: { flexGrow: 1, padding: Spacing.three },
  content: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    gap: Spacing.three,
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.one,
  },
  footerInner: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', gap: Spacing.two },
  card: {
    borderRadius: Spacing.three,
    borderWidth: 2,
    padding: Spacing.three,
    gap: Spacing.one,
  },
  dimmed: { opacity: 0.55 },
  state: { alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.five },
  badge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: Spacing.two,
  },
  segments: { flexDirection: 'row', borderRadius: Spacing.two, padding: Spacing.one },
  segment: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Spacing.two - 2,
  },
  infoRow: { flexDirection: 'row', gap: Spacing.three, alignItems: 'flex-start' },
  infoLabel: { width: 96 },
  infoValue: { flex: 1 },
  infoValueBox: { flex: 1, gap: Spacing.one },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 44 },
  chip: {
    minHeight: 44,
    minWidth: 76,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.two,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
