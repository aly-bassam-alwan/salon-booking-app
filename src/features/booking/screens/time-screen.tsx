import { Redirect, router } from 'expo-router';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { Button, FormMessage } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { EmptyState, ErrorState, LoadingState, Screen, layout } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatLocalDateLong, formatTime } from '@/lib/format';

import { useBookingDraft } from '../draft';
import { useSlotsByDate } from '../use-slots-by-date';

const GAP = Spacing.two;
const MIN_CELL_WIDTH = 76;

/**
 * How many time buttons fit per row: 3 on a small phone (320 pt), 4 on most
 * phones, up to 6 on tablets. Large text makes the buttons wider, so fewer fit.
 */
export function slotGridColumns(windowWidth: number, fontScale = 1): number {
  const content = Math.min(windowWidth, MaxContentWidth) - Spacing.three * 2;
  const cell = MIN_CELL_WIDTH * Math.max(1, fontScale);
  const fit = Math.floor((content + GAP) / (cell + GAP));
  return Math.min(6, Math.max(2, fit));
}

/** Step 4: free start times on the chosen day, as a grid of buttons. */
export function TimeScreen() {
  const { draft, dispatch } = useBookingDraft();
  const slots = useSlotsByDate(draft.serviceIds, draft.barber);
  const { width, fontScale } = useWindowDimensions();

  if (draft.serviceIds.length === 0) return <Redirect href="/customer" />;
  if (!draft.barber) return <Redirect href="/customer/barber" />;
  if (!draft.date) return <Redirect href="/customer/date" />;

  if (slots.status === 'loading') {
    return (
      <Screen>
        <LoadingState label="Finding free times…" />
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

  const date = draft.date;
  const times = slots.byDate.get(date) ?? [];
  const columns = slotGridColumns(width, fontScale);
  const content = Math.min(width, MaxContentWidth) - Spacing.three * 2;
  const cellWidth = Math.floor((content - GAP * (columns - 1)) / columns);

  function pickSlot(slot: Date) {
    dispatch({ type: 'setSlot', startsAt: slot.toISOString() });
    router.push('/customer/confirm');
  }

  return (
    <Screen refreshing={slots.refreshing} onRefresh={slots.refresh}>
      {draft.notice ? <FormMessage tone="error">{draft.notice}</FormMessage> : null}

      <View style={layout.between}>
        <View style={layout.flex}>
          <ThemedText type="smallBold" accessibilityRole="header">
            {formatLocalDateLong(date)}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            With {slots.barberName} · salon time
          </ThemedText>
        </View>
        <Button title="Change date" variant="secondary" onPress={() => router.back()} />
      </View>

      {times.length === 0 ? (
        <EmptyState
          title="No times available"
          message="This day is fully booked for what you picked. Another day may have room."
        >
          <Button title="Pick another date" onPress={() => router.back()} />
        </EmptyState>
      ) : (
        <View style={styles.grid} testID="slot-grid">
          {times.map((slot) => {
            const iso = slot.toISOString();
            return (
              <SlotButton
                key={iso}
                label={formatTime(slot, slots.timezone)}
                width={cellWidth}
                selected={draft.startsAt === iso}
                onPress={() => pickSlot(slot)}
              />
            );
          })}
        </View>
      )}
    </Screen>
  );
}

function SlotButton({
  label,
  width,
  selected,
  onPress,
}: {
  label: string;
  width: number;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      testID="slot-cell"
      accessibilityRole="button"
      accessibilityLabel={`${label}, available`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.cell,
        {
          width,
          backgroundColor: selected ? theme.primary : theme.backgroundElement,
          borderColor: selected ? theme.primary : theme.border,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <ThemedText
        type="smallBold"
        style={{ color: selected ? theme.onPrimary : theme.text }}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  cell: {
    minHeight: 48,
    paddingVertical: Spacing.three - Spacing.one,
    borderRadius: Spacing.two + Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
