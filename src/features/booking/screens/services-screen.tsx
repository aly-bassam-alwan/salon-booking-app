import { router } from 'expo-router';
import { View } from 'react-native';

import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Card, EmptyState, ErrorState, LoadingState, Screen, layout } from '@/components/ui';
import { useSalonSettings } from '@/features/settings/use-salon-settings';
import { formatDuration, formatMoney } from '@/lib/format';

import { selectedServices, useBookingDraft } from '../draft';
import { useServices } from '../queries';

/** Step 1: pick one or more services. */
export function ServicesScreen() {
  const { draft, dispatch } = useBookingDraft();
  const settings = useSalonSettings();
  const services = useServices();

  if (settings.isPending || services.isPending) {
    return (
      <Screen>
        <LoadingState label="Loading services…" />
      </Screen>
    );
  }
  if (settings.isError || services.isError) {
    return (
      <Screen>
        <ErrorState
          onRetry={() => {
            void settings.refetch();
            void services.refetch();
          }}
        />
      </Screen>
    );
  }

  const currency = settings.data.currency;
  const totals = selectedServices(services.data, draft.serviceIds);
  const count = totals.services.length;
  const summary =
    count === 0
      ? 'Choose at least one service'
      : `${count} ${count === 1 ? 'service' : 'services'} · ${formatDuration(totals.durationMinutes)} · ${formatMoney(totals.priceMinor, currency)}`;

  return (
    <Screen
      refreshing={services.isRefetching}
      onRefresh={() => void services.refetch()}
      footer={
        <>
          <ThemedText type="smallBold" accessibilityLiveRegion="polite" testID="booking-summary">
            {summary}
          </ThemedText>
          <Button
            title="Next"
            disabled={count === 0}
            onPress={() => router.push('/customer/barber')}
          />
        </>
      }
    >
      <ThemedText themeColor="textSecondary">
        Pick everything you&apos;d like done. Times are shown in 30-minute steps.
      </ThemedText>
      {services.data.length === 0 ? (
        <EmptyState
          title="No services available right now"
          message="Please check back later or call the salon."
        />
      ) : (
        services.data.map((service) => {
          const selected = draft.serviceIds.includes(service.id);
          const detail = `${formatDuration(service.durationMinutes)} · ${formatMoney(service.priceMinor, currency)}`;
          return (
            <Card
              key={service.id}
              accessibilityRole="checkbox"
              selected={selected}
              accessibilityLabel={`${service.name}, ${detail}`}
              onPress={() => dispatch({ type: 'toggleService', id: service.id })}
            >
              <View style={layout.between}>
                <ThemedText type="smallBold">{service.name}</ThemedText>
                <ThemedText type="smallBold" themeColor={selected ? 'primary' : 'textSecondary'}>
                  {selected ? '✓ Selected' : 'Add'}
                </ThemedText>
              </View>
              <ThemedText themeColor="textSecondary">{detail}</ThemedText>
              {service.description ? (
                <ThemedText type="small" themeColor="textSecondary">
                  {service.description}
                </ThemedText>
              ) : null}
            </Card>
          );
        })
      )}
    </Screen>
  );
}
