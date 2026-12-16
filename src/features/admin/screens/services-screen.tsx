import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, FormMessage } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Badge, Card, EmptyState, ErrorState, LoadingState, Screen, layout } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useSalonSettings } from '@/features/settings/use-salon-settings';
import { useTheme } from '@/hooks/use-theme';
import { formatDuration, formatMoney } from '@/lib/format';

import { useAllServices, useReorder } from '../queries';

/** Admin: every service (active or not), reorder with ↑ ↓, tap to edit. */
export function AdminServicesScreen() {
  const settings = useSalonSettings();
  const services = useAllServices();
  const reorder = useReorder('services');

  if (settings.isPending || services.isPending) {
    return (
      <Screen>
        <LoadingState />
      </Screen>
    );
  }
  if (settings.isError || services.isError) {
    return (
      <Screen>
        <ErrorState onRetry={() => void services.refetch()} />
      </Screen>
    );
  }

  const list = services.data;
  function move(index: number, by: -1 | 1) {
    const ids = list.map((s) => s.id);
    [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
    reorder.mutate(ids);
  }

  return (
    <Screen
      refreshing={services.isRefetching}
      onRefresh={() => void services.refetch()}
      footer={<Button title="Add service" onPress={() => router.push('/admin/services/new')} />}
    >
      {reorder.isError ? (
        <FormMessage tone="error">Could not save the new order. Please try again.</FormMessage>
      ) : null}
      {list.length === 0 ? (
        <EmptyState title="No services yet" message="Add the first one below." />
      ) : (
        list.map((s, index) => (
          <View key={s.id} style={layout.row}>
            <Card
              style={layout.flex}
              onPress={() => router.push(`/admin/services/${s.id}`)}
              accessibilityLabel={`${s.name}, ${formatDuration(s.durationMinutes)}, ${formatMoney(s.priceMinor, settings.data.currency)}${s.isActive ? '' : ', hidden'}`}
            >
              <View style={layout.between}>
                <ThemedText type="smallBold">{s.name}</ThemedText>
                {s.isActive ? null : <Badge label="Hidden" />}
              </View>
              <ThemedText themeColor="textSecondary">
                {formatDuration(s.durationMinutes)} ·{' '}
                {formatMoney(s.priceMinor, settings.data.currency)}
              </ThemedText>
            </Card>
            <View style={styles.arrows}>
              <Arrow
                symbol="↑"
                label={`Move ${s.name} up`}
                disabled={index === 0 || reorder.isPending}
                onPress={() => move(index, -1)}
              />
              <Arrow
                symbol="↓"
                label={`Move ${s.name} down`}
                disabled={index === list.length - 1 || reorder.isPending}
                onPress={() => move(index, 1)}
              />
            </View>
          </View>
        ))
      )}
    </Screen>
  );
}

export function Arrow({
  symbol,
  label,
  disabled,
  onPress,
}: {
  symbol: string;
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.arrow, { backgroundColor: theme.backgroundElement }, disabled && styles.dim]}
    >
      <ThemedText type="smallBold">{symbol}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  arrows: { gap: Spacing.one },
  arrow: {
    width: 40,
    height: 36,
    borderRadius: Spacing.two,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dim: { opacity: 0.3 },
});
