import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, FormMessage, TextField } from '@/components/form';
import { Stepper } from '@/components/steppers';
import { ThemedText } from '@/components/themed-text';
import {
  Card,
  Chip,
  ErrorState,
  LoadingState,
  Screen,
  SectionTitle,
  ToggleRow,
  layout,
} from '@/components/ui';
import { bookingErrorCode, bookingErrorMessage } from '@/features/booking/errors';
import { useSalonSettings } from '@/features/settings/use-salon-settings';
import { useNow } from '@/hooks/use-now';
import { confirmAsync } from '@/lib/confirm';
import {
  addDays,
  formatDate,
  formatLocalDateLong,
  formatTimeRange,
  localDateOf,
} from '@/lib/format';

import { conflictsFromError, type TimeOffBlock, type TimeOffConflict } from '../api';
import { expandTimeOff, stepTime, toMinutes, WEEK, type TimeOffForm } from '../logic';
import { useAddTimeOff, useAllBarbers, useDeleteTimeOff, useTimeOff } from '../queries';

/**
 * Admin: a barber's blocks (or salon-wide closures for id "salon"): single,
 * all-day (one or more days) or repeating weekly. Blocks over existing
 * bookings are refused by the database, which lists them here (SPEC §3.7).
 */
export function TimeOffScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const barberId = id === 'salon' ? null : id;
  const now = useNow(60_000);
  const settings = useSalonSettings();
  const barbers = useAllBarbers();
  const [from] = useState(() => now.toISOString());
  const blocks = useTimeOff(barberId, from);

  if (settings.isPending || blocks.isPending) {
    return (
      <Screen>
        <LoadingState />
      </Screen>
    );
  }
  if (settings.isError || blocks.isError) {
    return (
      <Screen>
        <ErrorState
          onRetry={() => {
            void settings.refetch();
            void blocks.refetch();
          }}
        />
      </Screen>
    );
  }
  const tz = settings.data.timezone;
  const name = barberId
    ? (barbers.data?.find((b) => b.id === barberId)?.displayName ?? 'Barber')
    : 'Whole salon';

  return (
    <Screen refreshing={blocks.isRefetching} onRefresh={() => void blocks.refetch()}>
      <Stack.Screen options={{ title: `${name}: time off` }} />
      <AddTimeOff barberId={barberId} timezone={tz} today={localDateOf(now, tz)} />
      <SectionTitle>Upcoming</SectionTitle>
      {blocks.data.length === 0 ? (
        <ThemedText themeColor="textSecondary">Nothing blocked.</ThemedText>
      ) : (
        blocks.data.map((b) => <BlockRow key={b.id} block={b} timezone={tz} />)
      )}
    </Screen>
  );
}

function BlockRow({ block, timezone }: { block: TimeOffBlock; timezone: string }) {
  const remove = useDeleteTimeOff();
  const sameDay = localDateOf(block.startsAt, timezone) === localDateOf(block.endsAt, timezone);
  const when = sameDay
    ? `${formatDate(block.startsAt, timezone)}, ${formatTimeRange(block.startsAt, block.endsAt, timezone)}`
    : `${formatDate(block.startsAt, timezone)} – ${formatDate(new Date(new Date(block.endsAt).getTime() - 1), timezone)}`;

  async function onDelete() {
    const ok = await confirmAsync({
      title: 'Remove this time off?',
      message: `${when}. These times become bookable again.`,
      confirmLabel: 'Remove',
      destructive: true,
    });
    if (ok) remove.mutate(block.id);
  }

  return (
    <Card>
      <View style={layout.between}>
        <View style={layout.flex}>
          <ThemedText type="smallBold">{when}</ThemedText>
          {block.reason ? <ThemedText themeColor="textSecondary">{block.reason}</ThemedText> : null}
        </View>
        <Button
          title="Remove"
          variant="secondary"
          loading={remove.isPending}
          onPress={() => void onDelete()}
        />
      </View>
    </Card>
  );
}

function AddTimeOff({
  barberId,
  timezone,
  today,
}: {
  barberId: string | null;
  timezone: string;
  today: string;
}) {
  const add = useAddTimeOff(barberId);
  const [form, setForm] = useState<TimeOffForm>({
    fromDate: today,
    toDate: today,
    allDay: barberId === null,
    startTime: '13:00',
    endTime: '14:00',
    repeat: null,
  });
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<TimeOffConflict[]>([]);
  const [added, setAdded] = useState<number | null>(null);

  function update(change: Partial<TimeOffForm>) {
    setError(null);
    setConflicts([]);
    setAdded(null);
    setForm((f) => ({ ...f, ...change }));
  }

  async function onAdd() {
    const result = expandTimeOff(form, timezone);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    try {
      await add.mutateAsync({ periods: result.periods, reason: reason.trim() || null });
      setAdded(result.periods.length);
      setReason('');
    } catch (e) {
      if (bookingErrorCode(e) === 'TIME_OFF_CONFLICT') setConflicts(conflictsFromError(e));
      setError(bookingErrorMessage(e, { minLeadMinutes: 0, bookingWindowDays: 0 }));
    }
  }

  const repeat = form.repeat;
  return (
    <Card>
      <SectionTitle>Add time off</SectionTitle>
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      {conflicts.map((c) => (
        <Card
          key={c.id}
          onPress={() => router.push(`/admin/appointment/${c.id}`)}
          accessibilityLabel={`Conflicting booking: ${c.customerName} with ${c.barberName}, ${formatDate(c.startsAt, timezone)} ${formatTimeRange(c.startsAt, c.endsAt, timezone)}. Open to cancel.`}
        >
          <ThemedText type="smallBold">
            {formatDate(c.startsAt, timezone)}, {formatTimeRange(c.startsAt, c.endsAt, timezone)}
          </ThemedText>
          <ThemedText themeColor="textSecondary">
            {c.customerName} with {c.barberName} · tap to open
          </ThemedText>
        </Card>
      ))}
      {added !== null ? (
        <FormMessage tone="success">
          Added {added} {added === 1 ? 'block' : 'blocks'}.
        </FormMessage>
      ) : null}

      <DateRow
        label={repeat ? 'Starting' : form.allDay ? 'From' : 'Date'}
        date={form.fromDate}
        min={today}
        onChange={(fromDate) =>
          update({ fromDate, toDate: form.toDate < fromDate ? fromDate : form.toDate })
        }
      />
      <ToggleRow
        label="All day"
        value={form.allDay}
        onValueChange={(allDay) => update({ allDay })}
      />
      {form.allDay && !repeat ? (
        <DateRow
          label="Until"
          date={form.toDate}
          min={form.fromDate}
          onChange={(toDate) => update({ toDate })}
        />
      ) : null}
      {!form.allDay ? (
        <>
          <View style={layout.between}>
            <ThemedText themeColor="textSecondary">Start</ThemedText>
            <Stepper
              label="Start time"
              value={form.startTime}
              onDecrement={() => update({ startTime: stepTime(form.startTime, -1) })}
              onIncrement={() => update({ startTime: stepTime(form.startTime, 1) })}
            />
          </View>
          <View style={layout.between}>
            <ThemedText themeColor="textSecondary">End</ThemedText>
            <Stepper
              label="End time"
              value={form.endTime}
              canDecrement={toMinutes(form.endTime) > 30}
              onDecrement={() => update({ endTime: stepTime(form.endTime, -1) })}
              onIncrement={() => update({ endTime: stepTime(form.endTime, 1) })}
            />
          </View>
        </>
      ) : null}

      <ToggleRow
        label="Repeat weekly"
        value={repeat !== null}
        onValueChange={(on) =>
          update({
            repeat: on ? { weekdays: [], until: addDays(form.fromDate, 27) } : null,
          })
        }
      />
      {repeat ? (
        <>
          <View style={layout.wrap}>
            {WEEK.map(({ weekday, label }) => {
              const selected = repeat.weekdays.includes(weekday);
              return (
                <Chip
                  key={weekday}
                  label={label.slice(0, 3)}
                  accessibilityLabel={label}
                  selected={selected}
                  onPress={() =>
                    update({
                      repeat: {
                        ...repeat,
                        weekdays: selected
                          ? repeat.weekdays.filter((d) => d !== weekday)
                          : [...repeat.weekdays, weekday],
                      },
                    })
                  }
                />
              );
            })}
          </View>
          <DateRow
            label="Until"
            date={repeat.until}
            min={form.fromDate}
            onChange={(until) => update({ repeat: { ...repeat, until } })}
          />
        </>
      ) : null}

      <TextField
        label="Reason (internal, optional)"
        value={reason}
        onChangeText={setReason}
        placeholder={barberId ? 'Lunch, vacation…' : 'Public holiday…'}
        maxLength={100}
      />
      <Button title="Add time off" onPress={() => void onAdd()} loading={add.isPending} />
    </Card>
  );
}

function DateRow({
  label,
  date,
  min,
  onChange,
}: {
  label: string;
  date: string;
  min: string;
  onChange: (date: string) => void;
}) {
  return (
    <View style={layout.gap}>
      <ThemedText themeColor="textSecondary">{label}</ThemedText>
      <Stepper
        label={label}
        value={formatLocalDateLong(date)}
        canDecrement={date > min}
        onDecrement={() => onChange(addDays(date, -1))}
        onIncrement={() => onChange(addDays(date, 1))}
      />
    </View>
  );
}
