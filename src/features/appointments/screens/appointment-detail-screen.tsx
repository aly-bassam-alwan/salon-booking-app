import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { Button, FormMessage } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  InfoRow,
  LoadingState,
  Screen,
  layout,
} from '@/components/ui';
import { bookingErrorCode, bookingErrorMessage } from '@/features/booking/errors';
import { useSalonSettings } from '@/features/settings/use-salon-settings';
import { useNow } from '@/hooks/use-now';
import { confirmAsync } from '@/lib/confirm';
import { formatDate, formatDuration, formatMoney, formatTimeRange } from '@/lib/format';

import { canCustomerCancel, statusBadge } from '../logic';
import { useAppointment, useCancelAppointment } from '../queries';

/** Customer appointment detail, with Cancel until the cutoff (SPEC §3.6, §7). */
export function AppointmentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const now = useNow();
  const settings = useSalonSettings();
  const appointment = useAppointment(id);
  const cancel = useCancelAppointment();
  const [error, setError] = useState<string | null>(null);
  const [pastCutoff, setPastCutoff] = useState(false);
  const [cancelled, setCancelled] = useState(false);

  if (settings.isPending || appointment.isPending) {
    return (
      <Screen>
        <LoadingState />
      </Screen>
    );
  }
  if (settings.isError || appointment.isError) {
    return (
      <Screen>
        <ErrorState
          onRetry={() => {
            void settings.refetch();
            void appointment.refetch();
          }}
        />
      </Screen>
    );
  }
  if (!appointment.data) {
    return (
      <Screen>
        <EmptyState title="That appointment could not be found." />
      </Screen>
    );
  }

  const a = appointment.data;
  const s = settings.data;
  const tz = s.timezone;
  const phone = s.phone;
  const badge = statusBadge(a, now);
  const upcomingBooked = a.status === 'booked' && new Date(a.startsAt).getTime() > now.getTime();
  const showCancel =
    !pastCutoff && canCustomerCancel(a, now, s.cancellationCutoffMinutes) && !cancelled;
  const showCallSalon = upcomingBooked && !showCancel && !cancelled;

  async function onCancel() {
    const ok = await confirmAsync({
      title: 'Cancel appointment?',
      message: `${formatDate(a.startsAt, tz)} at ${formatTimeRange(a.startsAt, a.endsAt, tz)}`,
      confirmLabel: 'Cancel appointment',
      destructive: true,
    });
    if (!ok) return;
    setError(null);
    try {
      await cancel.mutateAsync(a.id);
      setCancelled(true);
    } catch (e) {
      if (bookingErrorCode(e) === 'PAST_CUTOFF') {
        // The cutoff passed while the screen was open.
        setPastCutoff(true);
        return;
      }
      setError(
        bookingErrorMessage(e, {
          minLeadMinutes: s.minLeadMinutes,
          bookingWindowDays: s.bookingWindowDays,
        }),
      );
    }
  }

  return (
    <Screen refreshing={appointment.isRefetching} onRefresh={() => void appointment.refetch()}>
      {cancelled ? <FormMessage tone="success">Your appointment was cancelled.</FormMessage> : null}
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      <Card>
        <View style={layout.between}>
          <ThemedText type="smallBold">{formatDate(a.startsAt, tz)}</ThemedText>
          <Badge label={badge.label} tone={badge.tone} />
        </View>
        <InfoRow label="Time" value={formatTimeRange(a.startsAt, a.endsAt, tz)} />
        <InfoRow label="Barber" value={a.barberName ?? 'Your barber'} />
        <InfoRow label="Duration" value={formatDuration(a.totalDurationMinutes)} />
        {a.note ? <InfoRow label="Your note" value={a.note} /> : null}
      </Card>
      <Card>
        {a.services.map((svc) => (
          <View key={svc.name} style={layout.between}>
            <ThemedText>{svc.name}</ThemedText>
            <ThemedText>{formatMoney(svc.priceMinor, a.currency)}</ThemedText>
          </View>
        ))}
        <View style={layout.between}>
          <ThemedText type="smallBold">Total</ThemedText>
          <ThemedText type="smallBold">{formatMoney(a.totalPriceMinor, a.currency)}</ThemedText>
        </View>
      </Card>

      {showCancel ? (
        <>
          <Button
            title="Cancel appointment"
            variant="secondary"
            loading={cancel.isPending}
            onPress={() => void onCancel()}
          />
          <ThemedText type="small" themeColor="textSecondary">
            You can cancel in the app up to {formatDuration(s.cancellationCutoffMinutes)} before the
            start.
          </ThemedText>
        </>
      ) : null}
      {showCallSalon ? (
        <FormMessage tone="info">
          Please call the salon to cancel.
          {phone ? (
            <>
              {' '}
              <ThemedText
                type="linkPrimary"
                accessibilityRole="link"
                accessibilityLabel={`Call the salon, ${phone}`}
                onPress={() => void Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`)}
              >
                {phone}
              </ThemedText>
            </>
          ) : null}
        </FormMessage>
      ) : null}
    </Screen>
  );
}
