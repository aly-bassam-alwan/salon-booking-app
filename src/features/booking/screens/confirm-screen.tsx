import * as Haptics from 'expo-haptics';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, FormMessage, TextField } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Card, ErrorState, InfoRow, LoadingState, Screen, layout } from '@/components/ui';
import { useSalonSettings } from '@/features/settings/use-salon-settings';
import { formatDate, formatDuration, formatMoney, formatTimeRange } from '@/lib/format';

import { selectedServices, useBookingDraft } from '../draft';
import { bookingErrorCode, bookingErrorMessage, type BookingErrorCode } from '../errors';
import { useBarbers, useBookAppointment, useServices } from '../queries';

/** Errors that mean "this time is no longer valid": go back and pick another. */
const PICK_ANOTHER_TIME: readonly BookingErrorCode[] = [
  'SLOT_UNAVAILABLE',
  'TOO_SOON',
  'OUT_OF_WINDOW',
  'OUTSIDE_WORKING_HOURS',
  'INVALID_TIME',
];

export const NOTE_MAX_LENGTH = 280;

/** Step 4: summary, optional note, Book. */
export function ConfirmScreen() {
  const { draft, dispatch } = useBookingDraft();
  const settings = useSalonSettings();
  const services = useServices();
  const barbers = useBarbers();
  const book = useBookAppointment();
  const [error, setError] = useState<string | null>(null);

  // After booking the draft is cleared while we move to the success screen.
  if (draft.result) return null;
  if (draft.serviceIds.length === 0) return <Redirect href="/customer" />;
  if (!draft.barber || !draft.startsAt) return <Redirect href="/customer/time" />;

  if (settings.isPending || services.isPending || barbers.isPending) {
    return (
      <Screen>
        <LoadingState />
      </Screen>
    );
  }
  if (settings.isError || services.isError || barbers.isError) {
    return (
      <Screen>
        <ErrorState
          onRetry={() => {
            void settings.refetch();
            void services.refetch();
            void barbers.refetch();
          }}
        />
      </Screen>
    );
  }

  const { timezone, currency } = settings.data;
  const totals = selectedServices(services.data, draft.serviceIds);
  const startsAt = draft.startsAt;
  const endsAt = new Date(new Date(startsAt).getTime() + totals.durationMinutes * 60_000);
  const barber = draft.barber;
  const barberLabel =
    barber.kind === 'any'
      ? 'Any available (assigned when you book)'
      : (barbers.data.find((b) => b.id === barber.id)?.displayName ?? 'Selected barber');

  const messageSettings = {
    minLeadMinutes: settings.data.minLeadMinutes,
    bookingWindowDays: settings.data.bookingWindowDays,
  };

  async function onBook() {
    setError(null);
    try {
      const result = await book.mutateAsync({
        barberId: barber.kind === 'any' ? null : barber.id,
        serviceIds: totals.services.map((s) => s.id),
        startsAt,
        note: draft.note,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      dispatch({ type: 'booked', result });
      router.replace('/customer/success');
    } catch (e) {
      const code = bookingErrorCode(e);
      const message = bookingErrorMessage(e, messageSettings);
      if (code && PICK_ANOTHER_TIME.includes(code)) {
        // "Sorry, that time was just taken": back to fresh slots.
        dispatch({ type: 'slotTaken', message });
        router.back();
        return;
      }
      setError(message);
    }
  }

  return (
    <Screen footer={<Button title="Book" onPress={() => void onBook()} loading={book.isPending} />}>
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      <Card>
        <InfoRow label="Date" value={formatDate(startsAt, timezone)} />
        <InfoRow label="Time" value={formatTimeRange(startsAt, endsAt, timezone)} />
        <InfoRow label="Barber" value={barberLabel} />
      </Card>
      <Card>
        {totals.services.map((s) => (
          <View key={s.id} style={layout.between}>
            <ThemedText>
              {s.name} · {formatDuration(s.durationMinutes)}
            </ThemedText>
            <ThemedText>{formatMoney(s.priceMinor, currency)}</ThemedText>
          </View>
        ))}
        <View style={layout.between}>
          <ThemedText type="smallBold">Total · {formatDuration(totals.durationMinutes)}</ThemedText>
          <ThemedText type="smallBold" testID="confirm-total">
            {formatMoney(totals.priceMinor, currency)}
          </ThemedText>
        </View>
      </Card>
      <TextField
        label="Note for the barber (optional)"
        value={draft.note}
        onChangeText={(note) => dispatch({ type: 'setNote', note })}
        maxLength={NOTE_MAX_LENGTH}
        multiline
        placeholder="Anything we should know?"
      />
      <ThemedText type="small" themeColor="textSecondary">
        Pay at the salon. You can cancel in the app up to{' '}
        {formatDuration(settings.data.cancellationCutoffMinutes)} before your appointment.
      </ThemedText>
    </Screen>
  );
}
