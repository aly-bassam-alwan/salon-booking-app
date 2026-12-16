import { Redirect, router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { FormMessage } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Chip, EmptyState, ErrorState, LoadingState, Screen, layout } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useSalonSettings } from '@/features/settings/use-salon-settings';
import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme';
import { formatLocalDateLong, formatTime, localDateParts } from '@/lib/format';

import { selectedServices, useBookingDraft } from '../draft';
import { useAvailabilityData, useBarbers, useBookingWindow, useServices } from '../queries';
import { slotsByDate } from '../slots';

/** Step 3: a date strip (the booking window) and a grid of free start times. */
export function TimeScreen() {
  const { draft, dispatch } = useBookingDraft();
  const now = useNow();
  const settings = useSalonSettings();
  const services = useServices();
  const barbers = useBarbers();
  const bookingWindow = useBookingWindow();
  const availability = useAvailabilityData();
  const queries = [settings, services, barbers, bookingWindow, availability];

  if (draft.serviceIds.length === 0) return <Redirect href="/customer" />;
  if (!draft.barber) return <Redirect href="/customer/barber" />;

  if (queries.some((q) => q.isPending)) {
    return (
      <Screen>
        <LoadingState label="Finding free times…" />
      </Screen>
    );
  }
  if (
    settings.isError ||
    services.isError ||
    barbers.isError ||
    bookingWindow.isError ||
    availability.isError ||
    !settings.data ||
    !services.data ||
    !barbers.data ||
    !bookingWindow.data ||
    !availability.data
  ) {
    return (
      <Screen>
        <ErrorState onRetry={() => queries.forEach((q) => void q.refetch())} />
      </Screen>
    );
  }

  const { timezone } = settings.data;
  const { durationMinutes } = selectedServices(services.data, draft.serviceIds);
  const byDate = slotsByDate({
    dates: bookingWindow.data,
    choice: draft.barber,
    barberIds: barbers.data.map((b) => b.id),
    workingHours: availability.data.workingHours,
    busy: availability.data.busy,
    durationMinutes,
    timezone,
    now,
    minLeadMinutes: settings.data.minLeadMinutes,
    slotIntervalMinutes: settings.data.slotIntervalMinutes,
  });

  // Until the customer picks a date: the first one with a free time.
  const date =
    draft.date && byDate.has(draft.date)
      ? draft.date
      : (bookingWindow.data.find((d) => (byDate.get(d)?.length ?? 0) > 0) ?? bookingWindow.data[0]);
  const slots = byDate.get(date) ?? [];
  const barberName =
    draft.barber.kind === 'any'
      ? 'any available barber'
      : (barbers.data.find((b) => b.id === (draft.barber as { id: string }).id)?.displayName ??
        'this barber');

  function pickSlot(slot: Date) {
    dispatch({ type: 'setDate', date });
    dispatch({ type: 'setSlot', startsAt: slot.toISOString() });
    router.push('/customer/confirm');
  }

  return (
    <Screen refreshing={availability.isRefetching} onRefresh={() => void availability.refetch()}>
      {draft.notice ? <FormMessage tone="error">{draft.notice}</FormMessage> : null}
      <ThemedText themeColor="textSecondary">
        Times for {barberName}, shown in salon time.
      </ThemedText>

      <DateStrip
        dates={bookingWindow.data}
        selected={date}
        hasSlots={(d) => (byDate.get(d)?.length ?? 0) > 0}
        onSelect={(d) => dispatch({ type: 'setDate', date: d })}
      />

      <ThemedText type="smallBold" accessibilityRole="header">
        {formatLocalDateLong(date)}
      </ThemedText>

      {slots.length === 0 ? (
        <EmptyState title="No times left on this day." message="Try another date." />
      ) : (
        <View style={layout.wrap} testID="slot-grid">
          {slots.map((slot) => {
            const label = formatTime(slot, timezone);
            return (
              <Chip
                key={slot.toISOString()}
                label={label}
                accessibilityLabel={`${label}, available`}
                selected={draft.startsAt === slot.toISOString()}
                onPress={() => pickSlot(slot)}
              />
            );
          })}
        </View>
      )}
    </Screen>
  );
}

function DateStrip({
  dates,
  selected,
  hasSlots,
  onSelect,
}: {
  dates: readonly string[];
  selected: string;
  hasSlots: (date: string) => boolean;
  onSelect: (date: string) => void;
}) {
  const theme = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.strip}
      accessibilityRole="tablist"
    >
      {dates.map((date) => {
        const parts = localDateParts(date);
        const active = date === selected;
        const open = hasSlots(date);
        const color = active ? theme.onPrimary : open ? theme.text : theme.textSecondary;
        return (
          <Pressable
            key={date}
            accessibilityRole="tab"
            accessibilityLabel={`${formatLocalDateLong(date)}${open ? '' : ', fully booked'}`}
            accessibilityState={{ selected: active, disabled: !open }}
            disabled={!open}
            onPress={() => onSelect(date)}
            style={[
              styles.day,
              {
                backgroundColor: active ? theme.primary : theme.backgroundElement,
                opacity: open || active ? 1 : 0.45,
              },
            ]}
          >
            <ThemedText type="small" style={{ color }}>
              {parts.weekday}
            </ThemedText>
            <ThemedText type="smallBold" style={[styles.dayNumber, { color }]}>
              {parts.day}
            </ThemedText>
            <ThemedText type="small" style={{ color }}>
              {parts.month}
            </ThemedText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  strip: { gap: Spacing.two, paddingVertical: Spacing.one },
  day: {
    width: 60,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.three,
    alignItems: 'center',
  },
  dayNumber: { fontSize: 20, lineHeight: 26 },
});
