import { router } from 'expo-router';

import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Card, InfoRow, Screen } from '@/components/ui';
import { useSalonSettings } from '@/features/settings/use-salon-settings';
import { formatDate, formatTimeRange } from '@/lib/format';

import { useBookingDraft } from '../draft';
import { useBarbers } from '../queries';

/** Step 5: booked! Shows who the barber is (also for "any available"). */
export function SuccessScreen() {
  const { draft, dispatch } = useBookingDraft();
  const settings = useSalonSettings();
  const barbers = useBarbers();
  const result = draft.result;

  function finish(goToAppointments: boolean) {
    dispatch({ type: 'reset' });
    router.dismissTo('/customer');
    if (goToAppointments) router.navigate('/customer/appointments');
  }

  if (!result || !settings.data) {
    return (
      <Screen title="Book">
        <Button title="Start a new booking" onPress={() => finish(false)} />
      </Screen>
    );
  }

  const tz = settings.data.timezone;
  const barberName =
    barbers.data?.find((b) => b.id === result.barberId)?.displayName ?? 'Your barber';

  return (
    <Screen
      title="You're booked!"
      footer={
        <>
          <Button title="View my appointments" onPress={() => finish(true)} />
          <Button title="Done" variant="secondary" onPress={() => finish(false)} />
        </>
      }
    >
      <ThemedText themeColor="textSecondary" accessibilityLiveRegion="polite">
        See you at {settings.data.name}.
      </ThemedText>
      <Card>
        <InfoRow label="Barber" value={barberName} />
        <InfoRow label="Date" value={formatDate(result.startsAt, tz)} />
        <InfoRow label="Time" value={formatTimeRange(result.startsAt, result.endsAt, tz)} />
      </Card>
    </Screen>
  );
}
