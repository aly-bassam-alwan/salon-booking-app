import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button, FormMessage } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Badge, Card, EmptyState, ErrorState, LoadingState, Screen, layout } from '@/components/ui';
import { Spacing } from '@/constants/theme';

import { useAllBarbers, useReorder } from '../queries';
import { Arrow } from './services-screen';

/** Admin: barbers (active or not), order, and salon-wide closures. */
export function AdminBarbersScreen() {
  const barbers = useAllBarbers();
  const reorder = useReorder('barbers');

  if (barbers.isPending) {
    return (
      <Screen>
        <LoadingState />
      </Screen>
    );
  }
  if (barbers.isError) {
    return (
      <Screen>
        <ErrorState onRetry={() => void barbers.refetch()} />
      </Screen>
    );
  }

  const list = barbers.data;
  function move(index: number, by: -1 | 1) {
    const ids = list.map((b) => b.id);
    [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
    reorder.mutate(ids);
  }

  return (
    <Screen
      refreshing={barbers.isRefetching}
      onRefresh={() => void barbers.refetch()}
      footer={<Button title="Add barber" onPress={() => router.push('/admin/barbers/new')} />}
    >
      {reorder.isError ? (
        <FormMessage tone="error">Could not save the new order. Please try again.</FormMessage>
      ) : null}
      <Card
        onPress={() => router.push('/admin/barbers/salon/time-off')}
        accessibilityLabel="Salon closures and holidays"
      >
        <ThemedText type="smallBold">Salon closures</ThemedText>
        <ThemedText themeColor="textSecondary">
          Holidays and days the whole salon is closed
        </ThemedText>
      </Card>
      {list.length === 0 ? (
        <EmptyState title="No barbers yet" message="Add the first one below." />
      ) : (
        list.map((b, index) => (
          <View key={b.id} style={layout.row}>
            <Card
              style={layout.flex}
              onPress={() => router.push(`/admin/barbers/${b.id}`)}
              accessibilityLabel={`${b.displayName}${b.isActive ? '' : ', not bookable'}${b.profileId ? '' : ', no login'}`}
            >
              <View style={layout.between}>
                <ThemedText type="smallBold">{b.displayName}</ThemedText>
                <View style={styles.badges}>
                  {b.isActive ? null : <Badge label="Not bookable" />}
                  {b.profileId ? null : <Badge label="No login" tone="info" />}
                </View>
              </View>
              {b.bio ? <ThemedText themeColor="textSecondary">{b.bio}</ThemedText> : null}
            </Card>
            <View style={styles.arrows}>
              <Arrow
                symbol="↑"
                label={`Move ${b.displayName} up`}
                disabled={index === 0 || reorder.isPending}
                onPress={() => move(index, -1)}
              />
              <Arrow
                symbol="↓"
                label={`Move ${b.displayName} down`}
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

const styles = StyleSheet.create({
  arrows: { gap: Spacing.one },
  badges: { flexDirection: 'row', gap: Spacing.one },
});
