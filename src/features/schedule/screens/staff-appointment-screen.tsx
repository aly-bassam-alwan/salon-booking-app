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
import { statusBadge } from '@/features/appointments/logic';
import { useCancelAppointment } from '@/features/appointments/queries';
import { bookingErrorMessage } from '@/features/booking/errors';
import { useSalonSettings } from '@/features/settings/use-salon-settings';
import { useNow } from '@/hooks/use-now';
import { confirmAsync } from '@/lib/confirm';
import { formatDate, formatDuration, formatMoney, formatTimeRange } from '@/lib/format';

import { useStaffAppointment } from '../queries';

/**
 * Appointment detail for the barber (their own) and admin (any): customer
 * name and phone, services, note. Staff may cancel a booked appointment at
 * any time (SPEC §3.6); the database checks who is allowed.
 */
export function StaffAppointmentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const now = useNow();
  const settings = useSalonSettings();
  const appointment = useStaffAppointment(id);
  const cancel = useCancelAppointment();
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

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
  const badge = statusBadge(a, now);
  const phone = a.customerPhone;
  const canCancel = a.status === 'booked' && new Date(a.endsAt).getTime() > now.getTime();

  async function onCancel() {
    const ok = await confirmAsync({
      title: 'Cancel this appointment?',
      message: `${a.customerName}, ${formatDate(a.startsAt, tz)} ${formatTimeRange(a.startsAt, a.endsAt, tz)}. Let the customer know.`,
      confirmLabel: 'Cancel appointment',
      destructive: true,
    });
    if (!ok) return;
    setMessage(null);
    try {
      await cancel.mutateAsync(a.id);
      setMessage({
        tone: 'success',
        text: 'The appointment was cancelled. The time is free again.',
      });
    } catch (e) {
      setMessage({
        tone: 'error',
        text: bookingErrorMessage(e, {
          minLeadMinutes: s.minLeadMinutes,
          bookingWindowDays: s.bookingWindowDays,
        }),
      });
    }
  }

  return (
    <Screen refreshing={appointment.isRefetching} onRefresh={() => void appointment.refetch()}>
      {message ? <FormMessage tone={message.tone}>{message.text}</FormMessage> : null}
      <Card>
        <View style={layout.between}>
          <ThemedText type="smallBold">{formatDate(a.startsAt, tz)}</ThemedText>
          <Badge label={badge.label} tone={badge.tone} />
        </View>
        <InfoRow label="Time" value={formatTimeRange(a.startsAt, a.endsAt, tz)} />
        <InfoRow label="Barber" value={a.barberName} />
        <InfoRow label="Customer" value={a.customerName} />
        <InfoRow
          label="Phone"
          value={
            phone ? (
              <ThemedText
                type="linkPrimary"
                accessibilityRole="link"
                accessibilityLabel={`Call ${a.customerName}, ${phone}`}
                onPress={() => void Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`)}
              >
                {phone}
              </ThemedText>
            ) : (
              'Not given'
            )
          }
        />
        {a.note ? <InfoRow label="Note" value={a.note} /> : null}
      </Card>
      <Card>
        {a.services.map((svc) => (
          <View key={svc.name} style={layout.between}>
            <ThemedText>
              {svc.name} · {formatDuration(svc.durationMinutes)}
            </ThemedText>
            <ThemedText>{formatMoney(svc.priceMinor, a.currency)}</ThemedText>
          </View>
        ))}
        <View style={layout.between}>
          <ThemedText type="smallBold">Total · {formatDuration(a.totalDurationMinutes)}</ThemedText>
          <ThemedText type="smallBold">{formatMoney(a.totalPriceMinor, a.currency)}</ThemedText>
        </View>
      </Card>
      {canCancel && message?.tone !== 'success' ? (
        <Button
          title="Cancel appointment"
          variant="secondary"
          loading={cancel.isPending}
          onPress={() => void onCancel()}
        />
      ) : null}
    </Screen>
  );
}
