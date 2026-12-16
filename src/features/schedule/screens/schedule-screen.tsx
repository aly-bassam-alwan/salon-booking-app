import type { Href } from 'expo-router';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import {
  Badge,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  SectionTitle,
  layout,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { statusBadge } from '@/features/appointments/logic';
import { bookingErrorCode } from '@/features/booking/errors';
import { useSalonSettings } from '@/features/settings/use-salon-settings';
import { useNow } from '@/hooks/use-now';
import { useTheme } from '@/hooks/use-theme';
import { addDays, formatLocalDateLong, formatTimeRange, localDateOf } from '@/lib/format';

import { buildAgenda, type AgendaRow, type BarberDay } from '../agenda';
import { useSchedule } from '../queries';

export type BarberFilter = { id: string; name: string };

/**
 * A salon-local day: ‹ date ›, Today, and an agenda per barber (appointments,
 * hatched time off, free gaps). Barbers see their own day; the admin "Today"
 * tab passes `barbers` to filter by barber or see everyone.
 */
export function ScheduleScreen({
  title,
  appointmentHref,
  barbers,
}: {
  title: string;
  appointmentHref: (id: string) => Href;
  barbers?: readonly BarberFilter[];
}) {
  const now = useNow();
  const settings = useSalonSettings();
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const [barberId, setBarberId] = useState<string | null>(null);
  const today = settings.data ? localDateOf(now, settings.data.timezone) : null;
  const date = pickedDate ?? today;
  const schedule = useSchedule(date, barberId);
  const { refetch } = schedule;

  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );

  if (settings.isPending || !date || !today) {
    return (
      <Screen title={title}>
        <LoadingState />
      </Screen>
    );
  }
  if (settings.isError) {
    return (
      <Screen title={title}>
        <ErrorState onRetry={() => void settings.refetch()} />
      </Screen>
    );
  }
  const tz = settings.data.timezone;

  return (
    <Screen
      title={title}
      refreshing={schedule.isRefetching}
      onRefresh={() => void schedule.refetch()}
    >
      <DayNav date={date} today={today} onChange={setPickedDate} />
      {barbers && barbers.length > 0 ? (
        <View style={layout.wrap}>
          <Chip
            label="All barbers"
            selected={barberId === null}
            onPress={() => setBarberId(null)}
          />
          {barbers.map((b) => (
            <Chip
              key={b.id}
              label={b.name}
              selected={barberId === b.id}
              onPress={() => setBarberId(b.id)}
            />
          ))}
        </View>
      ) : null}

      {schedule.isPending ? (
        <LoadingState label="Loading schedule…" />
      ) : schedule.isError ? (
        bookingErrorCode(schedule.error) === 'NOT_ALLOWED' ? (
          <EmptyState
            title="No schedule linked to this account"
            message="Ask the salon admin to link your login to your barber profile."
          />
        ) : (
          <ErrorState onRetry={() => void schedule.refetch()} />
        )
      ) : (
        <Agenda
          days={buildAgenda(schedule.data)}
          timezone={tz}
          showNames={!barbers ? false : barberId === null}
          onOpen={(id) => router.push(appointmentHref(id))}
        />
      )}
    </Screen>
  );
}

function DayNav({
  date,
  today,
  onChange,
}: {
  date: string;
  today: string;
  onChange: (date: string) => void;
}) {
  return (
    <View style={styles.dayNav}>
      <NavButton label="Previous day" symbol="‹" onPress={() => onChange(addDays(date, -1))} />
      <View style={styles.dayLabel}>
        <ThemedText type="smallBold" accessibilityRole="header" style={styles.center}>
          {formatLocalDateLong(date)}
        </ThemedText>
        {date === today ? (
          <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
            Today
          </ThemedText>
        ) : null}
      </View>
      <NavButton label="Next day" symbol="›" onPress={() => onChange(addDays(date, 1))} />
      {date !== today ? (
        <View style={styles.todayButton}>
          <Button title="Today" variant="secondary" onPress={() => onChange(today)} />
        </View>
      ) : null}
    </View>
  );
}

function NavButton({
  label,
  symbol,
  onPress,
}: {
  label: string;
  symbol: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={[styles.navButton, { backgroundColor: theme.backgroundElement }]}
    >
      <ThemedText type="subtitle" style={styles.navSymbol}>
        {symbol}
      </ThemedText>
    </Pressable>
  );
}

function Agenda({
  days,
  timezone,
  showNames,
  onOpen,
}: {
  days: BarberDay[];
  timezone: string;
  showNames: boolean;
  onOpen: (appointmentId: string) => void;
}) {
  if (days.length === 0) {
    return (
      <EmptyState title="Nothing scheduled" message="No working hours or bookings this day." />
    );
  }
  return (
    <>
      {days.map((day) => (
        <View key={day.barberId} style={layout.gap}>
          {showNames || days.length > 1 ? (
            <SectionTitle>
              {day.barberName} · {day.bookedCount} {day.bookedCount === 1 ? 'booking' : 'bookings'}
            </SectionTitle>
          ) : null}
          {day.hours ? (
            <ThemedText type="small" themeColor="textSecondary">
              Working {formatTimeRange(day.hours.startsAt, day.hours.endsAt, timezone)}
            </ThemedText>
          ) : (
            <ThemedText type="small" themeColor="textSecondary">
              Not working this day
            </ThemedText>
          )}
          {day.rows.length === 0 ? (
            <ThemedText themeColor="textSecondary">No bookings.</ThemedText>
          ) : (
            day.rows.map((row) => (
              <AgendaRowView
                key={`${row.kind}-${row.startsAt}-${'item' in row ? row.item.id : ''}`}
                row={row}
                timezone={timezone}
                onOpen={onOpen}
              />
            ))
          )}
        </View>
      ))}
    </>
  );
}

function AgendaRowView({
  row,
  timezone,
  onOpen,
}: {
  row: AgendaRow;
  timezone: string;
  onOpen: (id: string) => void;
}) {
  const theme = useTheme();
  const time = formatTimeRange(row.startsAt, row.endsAt, timezone);

  if (row.kind === 'free') {
    return (
      <View style={styles.freeRow} accessibilityLabel={`${time}, free`}>
        <ThemedText type="small" themeColor="textSecondary">
          {time} · Free
        </ThemedText>
      </View>
    );
  }

  if (row.kind === 'time_off') {
    const label = row.item.barberId
      ? (row.item.reason ?? 'Time off')
      : `Salon closed${row.item.reason ? ` · ${row.item.reason}` : ''}`;
    return (
      <View
        accessibilityLabel={`${time}, ${label}`}
        style={[styles.timeOff, { borderColor: theme.border, backgroundColor: theme.background }]}
      >
        <ThemedText type="smallBold" themeColor="textSecondary">
          {time}
        </ThemedText>
        <ThemedText themeColor="textSecondary">{label}</ThemedText>
      </View>
    );
  }

  const a = row.item;
  const cancelled = a.status === 'cancelled';
  const services = a.services.map((s) => s.name).join(' + ');
  const badge = statusBadge(a, new Date(0));
  return (
    <Card
      onPress={() => onOpen(a.id)}
      accessibilityLabel={`${time}, ${a.customerName}, ${services}${cancelled ? ', cancelled' : ''}`}
      style={cancelled ? styles.cancelled : undefined}
    >
      <View style={layout.between}>
        <ThemedText type="smallBold">{time}</ThemedText>
        {a.status !== 'booked' ? <Badge label={badge.label} tone={badge.tone} /> : null}
      </View>
      <ThemedText>{a.customerName}</ThemedText>
      <ThemedText themeColor="textSecondary">{services}</ThemedText>
    </Card>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  dayNav: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' },
  dayLabel: { flex: 1, minWidth: 140 },
  navButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navSymbol: { lineHeight: 34 },
  todayButton: { width: '100%' },
  freeRow: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.one },
  timeOff: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: Spacing.three,
    padding: Spacing.three,
    gap: Spacing.one,
  },
  cancelled: { opacity: 0.6 },
});
