import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, FormMessage } from '@/components/form';
import { Stepper } from '@/components/steppers';
import { ThemedText } from '@/components/themed-text';
import { Card, ErrorState, LoadingState, Screen, ToggleRow, layout } from '@/components/ui';
import { bookingErrorMessage } from '@/features/booking/errors';

import type { HoursRow } from '../api';
import { formToHours, hoursToForm, stepTime, toMinutes, WEEK, type DayHours } from '../logic';
import { useAllBarbers, useBarberHours, useSetWorkingHours } from '../queries';

/** Admin: weekly hours, 7 rows with on/off and start/end in 30-min steps (SPEC §7). */
export function HoursScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const hours = useBarberHours(id);
  const barbers = useAllBarbers();

  if (hours.isPending) {
    return (
      <Screen>
        <LoadingState />
      </Screen>
    );
  }
  if (hours.isError) {
    return (
      <Screen>
        <ErrorState onRetry={() => void hours.refetch()} />
      </Screen>
    );
  }
  const name = barbers.data?.find((b) => b.id === id)?.displayName;
  return <HoursForm key={id} barberId={id} initial={hours.data} name={name} />;
}

function HoursForm({
  barberId,
  initial,
  name,
}: {
  barberId: string;
  initial: HoursRow[];
  name: string | undefined;
}) {
  const [days, setDays] = useState<DayHours[]>(() => hoursToForm(initial));
  const [message, setMessage] = useState<{
    tone: 'error' | 'success' | 'info';
    text: string;
  } | null>(null);
  const save = useSetWorkingHours(barberId);

  function update(weekday: number, change: Partial<DayHours>) {
    setMessage(null);
    setDays((current) => current.map((d) => (d.weekday === weekday ? { ...d, ...change } : d)));
  }

  async function onSave() {
    const result = formToHours(days);
    if (!result.ok) {
      const label = WEEK.find((w) => w.weekday === result.weekday)?.label;
      setMessage({ tone: 'error', text: `${label}: the end must be after the start.` });
      return;
    }
    try {
      const outside = await save.mutateAsync(result.rows);
      setMessage(
        outside > 0
          ? {
              tone: 'info',
              text: `Saved. ${outside} upcoming ${outside === 1 ? 'booking is' : 'bookings are'} now outside these hours. They are kept; contact the customers or cancel them if needed.`,
            }
          : { tone: 'success', text: 'Saved.' },
      );
    } catch (e) {
      setMessage({
        tone: 'error',
        text: bookingErrorMessage(e, { minLeadMinutes: 0, bookingWindowDays: 0 }),
      });
    }
  }

  return (
    <Screen
      footer={<Button title="Save hours" onPress={() => void onSave()} loading={save.isPending} />}
    >
      <Stack.Screen options={{ title: name ? `${name}: hours` : 'Working hours' }} />
      <ThemedText themeColor="textSecondary">
        In salon time. A day that is off has no bookings. For lunch breaks, add time off.
      </ThemedText>
      {message ? <FormMessage tone={message.tone}>{message.text}</FormMessage> : null}
      {WEEK.map(({ weekday, label }) => {
        const day = days.find((d) => d.weekday === weekday)!;
        return (
          <Card key={weekday}>
            <ToggleRow
              label={label}
              value={day.enabled}
              onValueChange={(enabled) => update(weekday, { enabled })}
            />
            {day.enabled ? (
              <View style={layout.gap}>
                <View style={layout.between}>
                  <ThemedText themeColor="textSecondary">Start</ThemedText>
                  <Stepper
                    label={`${label} start`}
                    value={day.startTime}
                    canDecrement={toMinutes(day.startTime) > 0}
                    canIncrement={toMinutes(day.startTime) < toMinutes('23:00')}
                    onDecrement={() => update(weekday, { startTime: stepTime(day.startTime, -1) })}
                    onIncrement={() => update(weekday, { startTime: stepTime(day.startTime, 1) })}
                  />
                </View>
                <View style={layout.between}>
                  <ThemedText themeColor="textSecondary">End</ThemedText>
                  <Stepper
                    label={`${label} end`}
                    value={day.endTime}
                    canDecrement={toMinutes(day.endTime) > 30}
                    canIncrement={toMinutes(day.endTime) < toMinutes('23:30')}
                    onDecrement={() => update(weekday, { endTime: stepTime(day.endTime, -1) })}
                    onIncrement={() => update(weekday, { endTime: stepTime(day.endTime, 1) })}
                  />
                </View>
              </View>
            ) : (
              <ThemedText themeColor="textSecondary">Day off</ThemedText>
            )}
          </Card>
        );
      })}
    </Screen>
  );
}
