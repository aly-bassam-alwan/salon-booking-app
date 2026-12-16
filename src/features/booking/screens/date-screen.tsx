import { Redirect, router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet } from 'react-native';

import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { EmptyState, ErrorState, LoadingState, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatLocalDateLong, localDateParts } from '@/lib/format';

import { useBookingDraft } from '../draft';
import { useSlotsByDate } from '../use-slots-by-date';

/** Step 3: a horizontal strip with every day of the booking window. */
export function DateScreen() {
  const { draft, dispatch } = useBookingDraft();
  const slots = useSlotsByDate(draft.serviceIds, draft.barber);

  if (draft.serviceIds.length === 0) return <Redirect href="/customer" />;
  if (!draft.barber) return <Redirect href="/customer/barber" />;

  if (slots.status === 'loading') {
    return (
      <Screen>
        <LoadingState label="Finding free days…" />
      </Screen>
    );
  }
  if (slots.status === 'error') {
    return (
      <Screen>
        <ErrorState onRetry={slots.retry} />
      </Screen>
    );
  }

  const { dates, byDate, barberName, today } = slots;
  const count = (d: string) => byDate.get(d)?.length ?? 0;
  const firstOpen = dates.find((d) => count(d) > 0) ?? null;
  // The customer's pick if it still has times, otherwise the first day that does.
  const selected = draft.date && count(draft.date) > 0 ? draft.date : firstOpen;
  const free = selected ? count(selected) : 0;

  function seeTimes() {
    if (!selected) return;
    dispatch({ type: 'setDate', date: selected });
    router.push('/customer/time');
  }

  return (
    <Screen
      refreshing={slots.refreshing}
      onRefresh={slots.refresh}
      footer={
        <>
          {selected ? (
            <ThemedText type="smallBold" testID="date-summary">
              {formatLocalDateLong(selected)} · {free} {free === 1 ? 'time' : 'times'} free
            </ThemedText>
          ) : null}
          <Button title="See times" onPress={seeTimes} disabled={!selected} />
        </>
      }
    >
      <ThemedText themeColor="textSecondary">
        Pick a day with {barberName}. Greyed-out days are fully booked.
      </ThemedText>

      <DateStrip
        dates={dates}
        selected={selected}
        today={today}
        hasSlots={(d) => count(d) > 0}
        onSelect={(d) => dispatch({ type: 'setDate', date: d })}
      />

      {firstOpen === null ? (
        <EmptyState
          title={`No free days in the next ${dates.length} days`}
          message="Try another barber, fewer services, or check back later."
        >
          <Button title="Choose another barber" variant="secondary" onPress={() => router.back()} />
        </EmptyState>
      ) : null}
    </Screen>
  );
}

function DateStrip({
  dates,
  selected,
  today,
  hasSlots,
  onSelect,
}: {
  dates: readonly string[];
  selected: string | null;
  today: string;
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
            style={({ pressed }) => [
              styles.day,
              {
                backgroundColor: active ? theme.primary : theme.backgroundElement,
                borderColor: active ? theme.primary : theme.border,
                opacity: open ? (pressed ? 0.7 : 1) : 0.4,
              },
            ]}
          >
            <ThemedText type="small" style={{ color }} maxFontSizeMultiplier={1.4}>
              {date === today ? 'Today' : parts.weekday}
            </ThemedText>
            <ThemedText
              type="smallBold"
              style={[styles.dayNumber, { color }]}
              maxFontSizeMultiplier={1.4}
            >
              {parts.day}
            </ThemedText>
            <ThemedText type="small" style={{ color }} maxFontSizeMultiplier={1.4}>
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
    minWidth: 64,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.two,
    borderRadius: Spacing.three,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    gap: Spacing.half,
  },
  dayNumber: { fontSize: 22, lineHeight: 28 },
});
