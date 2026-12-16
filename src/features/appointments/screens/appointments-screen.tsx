import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  SegmentedControl,
  layout,
} from '@/components/ui';
import { useSalonSettings } from '@/features/settings/use-salon-settings';
import { useNow } from '@/hooks/use-now';
import { formatDate, formatTimeRange } from '@/lib/format';

import type { Appointment } from '../api';
import { splitAppointments, statusBadge } from '../logic';
import { useMyAppointments } from '../queries';

type Tab = 'upcoming' | 'past';

/** "My appointments": Upcoming / Past, pull to refresh (SPEC §7). */
export function AppointmentsScreen() {
  const [tab, setTab] = useState<Tab>('upcoming');
  const now = useNow();
  const settings = useSalonSettings();
  const appointments = useMyAppointments();
  const { refetch } = appointments;

  // Refresh when coming back to this tab (e.g. right after booking).
  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );

  if (settings.isPending || appointments.isPending) {
    return (
      <Screen>
        <LoadingState label="Loading your appointments…" />
      </Screen>
    );
  }
  if (settings.isError || appointments.isError) {
    return (
      <Screen>
        <ErrorState
          onRetry={() => {
            void settings.refetch();
            void appointments.refetch();
          }}
        />
      </Screen>
    );
  }

  const { upcoming, past } = splitAppointments(appointments.data, now);
  const list = tab === 'upcoming' ? upcoming : past;
  const tz = settings.data.timezone;

  return (
    <Screen refreshing={appointments.isRefetching} onRefresh={() => void appointments.refetch()}>
      <SegmentedControl
        options={[
          { value: 'upcoming', label: `Upcoming (${upcoming.length})` },
          { value: 'past', label: 'Past' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {list.length === 0 ? (
        tab === 'upcoming' ? (
          <EmptyState title="No upcoming appointments" message="Your next visit will show up here.">
            <Button title="Book a visit" onPress={() => router.navigate('/customer')} />
          </EmptyState>
        ) : (
          <EmptyState title="No past appointments yet" />
        )
      ) : (
        list.map((a) => <AppointmentCard key={a.id} appointment={a} timezone={tz} now={now} />)
      )}
    </Screen>
  );
}

function AppointmentCard({
  appointment: a,
  timezone,
  now,
}: {
  appointment: Appointment;
  timezone: string;
  now: Date;
}) {
  const badge = statusBadge(a, now);
  const when = `${formatDate(a.startsAt, timezone)}, ${formatTimeRange(a.startsAt, a.endsAt, timezone)}`;
  const services = a.services.map((s) => s.name).join(' + ');
  return (
    <Card
      onPress={() => router.push(`/customer/appointments/${a.id}`)}
      accessibilityLabel={`${when}. ${services} with ${a.barberName ?? 'your barber'}. ${badge.label}`}
    >
      <View style={layout.between}>
        <ThemedText type="smallBold">{when}</ThemedText>
        <Badge label={badge.label} tone={badge.tone} />
      </View>
      <ThemedText>{services}</ThemedText>
      <ThemedText themeColor="textSecondary">with {a.barberName ?? 'your barber'}</ThemedText>
    </Card>
  );
}
