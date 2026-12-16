import { zodResolver } from '@hookform/resolvers/zod';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { Button, FormMessage } from '@/components/form';
import { Stepper } from '@/components/steppers';
import { ThemedText } from '@/components/themed-text';
import { EmptyState, ErrorState, LoadingState, Screen, ToggleRow } from '@/components/ui';
import { ControlledField } from '@/features/auth/controlled-field';
import { useSalonSettings } from '@/features/settings/use-salon-settings';
import { formatDuration, minorToMajorText, parseMoneyToMinor } from '@/lib/format';

import type { AdminService } from '../api';
import { useAllServices, useSaveService } from '../queries';

const MAX_DURATION = 480;

function serviceSchema(currency: string) {
  return z.object({
    name: z.string().trim().min(1, 'Please enter a name.').max(80),
    description: z.string().trim().max(300),
    // Positive multiple of 30 (same CHECK as the database).
    durationMinutes: z.number().int().min(30).max(MAX_DURATION).multipleOf(30),
    price: z
      .string()
      .refine((v) => parseMoneyToMinor(v, currency) !== null, 'Enter a price like 15 or 15.50.'),
    isActive: z.boolean(),
  });
}

/** Admin: create (/admin/services/new) or edit a service. */
export function ServiceEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const settings = useSalonSettings();
  const services = useAllServices();

  if (settings.isPending || services.isPending) {
    return (
      <Screen>
        <LoadingState />
      </Screen>
    );
  }
  if (settings.isError || services.isError) {
    return (
      <Screen>
        <ErrorState onRetry={() => void services.refetch()} />
      </Screen>
    );
  }
  const existing = services.data.find((s) => s.id === id);
  if (!isNew && !existing) {
    return (
      <Screen>
        <EmptyState title="That service could not be found." />
      </Screen>
    );
  }
  return (
    <ServiceForm
      key={id}
      id={isNew ? null : id}
      existing={existing}
      currency={settings.data.currency}
    />
  );
}

function ServiceForm({
  id,
  existing,
  currency,
}: {
  id: string | null;
  existing: AdminService | undefined;
  currency: string;
}) {
  const save = useSaveService();
  const [error, setError] = useState<string | null>(null);
  const schema = serviceSchema(currency);
  const { control, handleSubmit, formState } = useForm<z.input<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: existing?.name ?? '',
      description: existing?.description ?? '',
      durationMinutes: existing?.durationMinutes ?? 30,
      price: existing ? minorToMajorText(existing.priceMinor, currency) : '',
      isActive: existing?.isActive ?? true,
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    try {
      await save.mutateAsync({
        id,
        input: {
          name: values.name.trim(),
          description: values.description.trim() || null,
          durationMinutes: values.durationMinutes,
          priceMinor: parseMoneyToMinor(values.price, currency)!,
          isActive: values.isActive,
        },
      });
      router.back();
    } catch {
      setError('Could not save the service. Please try again.');
    }
  });

  return (
    <Screen
      footer={
        <Button title="Save" onPress={() => void onSubmit()} loading={formState.isSubmitting} />
      }
    >
      <Stack.Screen options={{ title: id ? 'Edit service' : 'New service' }} />
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      <ControlledField control={control} name="name" label="Name" />
      <ControlledField
        control={control}
        name="description"
        label="Description (optional)"
        multiline
      />
      <ThemedText type="smallBold">Duration</ThemedText>
      <Controller
        control={control}
        name="durationMinutes"
        render={({ field }) => (
          <Stepper
            label="Duration"
            value={formatDuration(field.value)}
            canDecrement={field.value > 30}
            canIncrement={field.value < MAX_DURATION}
            onDecrement={() => field.onChange(field.value - 30)}
            onIncrement={() => field.onChange(field.value + 30)}
          />
        )}
      />
      <ControlledField
        control={control}
        name="price"
        label={`Price (${currency})`}
        keyboardType="decimal-pad"
        placeholder="15.00"
      />
      <Controller
        control={control}
        name="isActive"
        render={({ field }) => (
          <ToggleRow
            label="Bookable (shown to customers)"
            value={field.value}
            onValueChange={field.onChange}
          />
        )}
      />
      <ThemedText type="small" themeColor="textSecondary">
        Changes apply to new bookings only. Existing bookings keep the name, duration and price they
        were booked with. Hide a service instead of deleting it.
      </ThemedText>
    </Screen>
  );
}
