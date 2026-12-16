import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { View } from 'react-native';
import { z } from 'zod';

import { Button, FormMessage } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Chip, ErrorState, LoadingState, Screen, SectionTitle, layout } from '@/components/ui';
import { ControlledField } from '@/features/auth/controlled-field';
import { updateSalonSettings, type SalonSettings } from '@/features/settings/api';
import { useSalonSettings } from '@/features/settings/use-salon-settings';
import { confirmAsync } from '@/lib/confirm';
import { queryKeys } from '@/lib/query-keys';

import { isValidCurrency, isValidTimeZone, knownTimeZones } from '../logic';

/** Whole number within the same range as the database CHECK constraint. */
const intInRange = (min: number, max: number) =>
  z
    .string()
    .trim()
    .regex(/^\d+$/, 'Enter a whole number.')
    .refine((v) => Number(v) >= min && Number(v) <= max, `Between ${min} and ${max}.`);

export const settingsSchema = z.object({
  name: z.string().trim().min(1, 'Please enter the salon name.').max(80),
  phone: z.string().trim().max(30),
  timezone: z.string().trim().refine(isValidTimeZone, 'Use an IANA name like Asia/Beirut.'),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .refine(isValidCurrency, 'Use a 3-letter ISO code like USD or QAR.'),
  bookingWindowDays: intInRange(1, 90),
  minLeadMinutes: intInRange(0, 1440),
  cancellationCutoffMinutes: intInRange(0, 10080),
});

type FormValues = z.input<typeof settingsSchema>;

function toForm(s: SalonSettings): FormValues {
  return {
    name: s.name,
    phone: s.phone ?? '',
    timezone: s.timezone,
    currency: s.currency,
    bookingWindowDays: String(s.bookingWindowDays),
    minLeadMinutes: String(s.minLeadMinutes),
    cancellationCutoffMinutes: String(s.cancellationCutoffMinutes),
  };
}

/** Admin: every salon_settings field (SPEC §3.9). The database validates again. */
export function SettingsScreen() {
  const settings = useSalonSettings();
  if (settings.isPending) {
    return (
      <Screen title="Salon settings">
        <LoadingState />
      </Screen>
    );
  }
  if (settings.isError) {
    return (
      <Screen title="Salon settings">
        <ErrorState onRetry={() => void settings.refetch()} />
      </Screen>
    );
  }
  return <SettingsForm current={settings.data} />;
}

function SettingsForm({ current }: { current: SalonSettings }) {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const { control, handleSubmit, formState, reset, setValue } = useForm<FormValues>({
    resolver: zodResolver(settingsSchema),
    defaultValues: toForm(current),
  });
  const timezoneText = useWatch({ control, name: 'timezone' }) ?? '';
  const suggestions =
    timezoneText.length >= 2 && !isValidTimeZone(timezoneText)
      ? knownTimeZones()
          .filter((tz) => tz.toLowerCase().includes(timezoneText.toLowerCase()))
          .slice(0, 6)
      : [];

  const onSubmit = handleSubmit(async (raw) => {
    const values = settingsSchema.parse(raw);
    setMessage(null);
    if (values.timezone !== current.timezone) {
      const ok = await confirmAsync({
        title: 'Change the salon timezone?',
        message:
          'Existing bookings stay at the same moment in time. Weekly working hours are read as wall-clock times in the new timezone.',
        confirmLabel: 'Change timezone',
      });
      if (!ok) return;
    }
    if (values.currency !== current.currency) {
      const ok = await confirmAsync({
        title: 'Change the currency?',
        message:
          'Prices are NOT converted. Re-enter every service price afterwards. Past bookings keep the currency they were booked in.',
        confirmLabel: 'Change currency',
      });
      if (!ok) return;
    }
    try {
      await updateSalonSettings({
        name: values.name,
        phone: values.phone || null,
        timezone: values.timezone,
        currency: values.currency,
        bookingWindowDays: Number(values.bookingWindowDays),
        minLeadMinutes: Number(values.minLeadMinutes),
        cancellationCutoffMinutes: Number(values.cancellationCutoffMinutes),
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings });
      void queryClient.invalidateQueries({ queryKey: queryKeys.bookingWindow });
      void queryClient.invalidateQueries({ queryKey: queryKeys.availability });
      reset({ ...raw, timezone: values.timezone, currency: values.currency });
      setMessage({ tone: 'success', text: 'Settings saved. They apply to the next booking.' });
    } catch (e) {
      setMessage({
        tone: 'error',
        text: `The database rejected the change: ${e instanceof Error ? e.message : 'unknown error'}`,
      });
    }
  });

  return (
    <Screen
      title="Salon settings"
      footer={
        <Button
          title="Save settings"
          onPress={() => void onSubmit()}
          loading={formState.isSubmitting}
        />
      }
    >
      {message ? <FormMessage tone={message.tone}>{message.text}</FormMessage> : null}
      <SectionTitle>Salon</SectionTitle>
      <ControlledField control={control} name="name" label="Salon name" />
      <ControlledField
        control={control}
        name="phone"
        label="Phone (shown as “call the salon”)"
        keyboardType="phone-pad"
        autoComplete="tel"
      />
      <SectionTitle>Region</SectionTitle>
      <ControlledField
        control={control}
        name="timezone"
        label="Timezone (IANA)"
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="Asia/Beirut"
      />
      {suggestions.length > 0 ? (
        <View style={layout.wrap}>
          {suggestions.map((tz) => (
            <Chip
              key={tz}
              label={tz}
              onPress={() => setValue('timezone', tz, { shouldValidate: true, shouldDirty: true })}
            />
          ))}
        </View>
      ) : null}
      <ControlledField
        control={control}
        name="currency"
        label="Currency (ISO code)"
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={3}
        placeholder="USD"
      />
      <SectionTitle>Booking rules</SectionTitle>
      <ControlledField
        control={control}
        name="bookingWindowDays"
        label="Booking window (days ahead, 1–90)"
        keyboardType="number-pad"
      />
      <ControlledField
        control={control}
        name="minLeadMinutes"
        label="Minimum notice (minutes, 0–1440)"
        keyboardType="number-pad"
      />
      <ControlledField
        control={control}
        name="cancellationCutoffMinutes"
        label="Customers can cancel until (minutes before, 0–10080)"
        keyboardType="number-pad"
      />
      <ThemedText type="small" themeColor="textSecondary">
        Appointment slots are 30 minutes. These rules are enforced by the database on every booking
        and cancellation.
      </ThemedText>
    </Screen>
  );
}
