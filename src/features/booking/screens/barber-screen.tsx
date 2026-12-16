import { Redirect, router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Card, EmptyState, ErrorState, LoadingState, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';

import { useBookingDraft, type BarberChoice } from '../draft';
import { useBarbers } from '../queries';

/** Step 2: a specific barber, or "Any available barber". */
export function BarberScreen() {
  const { draft, dispatch } = useBookingDraft();
  const barbers = useBarbers();

  if (draft.serviceIds.length === 0) return <Redirect href="/customer" />;

  function choose(barber: BarberChoice) {
    dispatch({ type: 'setBarber', barber });
    router.push('/customer/date');
  }

  if (barbers.isPending) {
    return (
      <Screen>
        <LoadingState label="Loading barbers…" />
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

  const isSelected = (choice: BarberChoice) =>
    draft.barber?.kind === choice.kind &&
    (choice.kind === 'any' || (draft.barber.kind === 'barber' && draft.barber.id === choice.id));

  return (
    <Screen refreshing={barbers.isRefetching} onRefresh={() => void barbers.refetch()}>
      <Card
        accessibilityRole="radio"
        selected={isSelected({ kind: 'any' })}
        accessibilityLabel="Any available barber"
        accessibilityHint="Shows every time at least one barber is free"
        onPress={() => choose({ kind: 'any' })}
      >
        <View style={styles.row}>
          <Avatar name="Any available barber" label="✦" />
          <View style={styles.text}>
            <ThemedText type="smallBold">Any available barber</ThemedText>
            <ThemedText themeColor="textSecondary">
              Most choice of times. We&apos;ll tell you who it is when you book.
            </ThemedText>
          </View>
        </View>
      </Card>
      {barbers.data.length === 0 ? (
        <EmptyState title="No barbers are taking bookings right now" />
      ) : (
        barbers.data.map((barber) => (
          <Card
            key={barber.id}
            accessibilityRole="radio"
            selected={isSelected({ kind: 'barber', id: barber.id })}
            accessibilityLabel={barber.displayName}
            onPress={() => choose({ kind: 'barber', id: barber.id })}
          >
            <View style={styles.row}>
              <Avatar name={barber.displayName} photoUrl={barber.photoUrl} />
              <View style={styles.text}>
                <ThemedText type="smallBold">{barber.displayName}</ThemedText>
                {barber.bio ? (
                  <ThemedText themeColor="textSecondary" numberOfLines={2}>
                    {barber.bio}
                  </ThemedText>
                ) : null}
              </View>
            </View>
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  text: { flex: 1, gap: Spacing.half },
});
