import { zodResolver } from '@hookform/resolvers/zod';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { Button, FormMessage, TextField } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  SectionTitle,
  ToggleRow,
} from '@/components/ui';
import { ControlledField } from '@/features/auth/controlled-field';
import { bookingErrorCode } from '@/features/booking/errors';

import type { AdminBarber } from '../api';
import { useAllBarbers, useInviteBarber, useSaveBarber } from '../queries';

const barberSchema = z.object({
  displayName: z.string().trim().min(1, 'Please enter a name.').max(60),
  bio: z.string().trim().max(200),
  isActive: z.boolean(),
});

const emailSchema = z.string().trim().toLowerCase().pipe(z.email());

/** Messages for the admin-invite-barber Edge Function's error codes. */
export const INVITE_ERRORS: Record<string, string> = {
  NOT_ALLOWED: "You don't have permission to do that.",
  INVALID_EMAIL: 'Please enter a valid email address.',
  INVALID_BARBER: 'That barber could not be found.',
  ALREADY_LINKED: 'This barber already has a login.',
  ACCOUNT_IN_USE: 'That account is already linked to another barber.',
};

/** Admin: create (/admin/barbers/new) or edit a barber; invite their login. */
export function BarberEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const barbers = useAllBarbers();

  if (barbers.isPending) {
    return (
      <Screen>
        <LoadingState />
      </Screen>
    );
  }
  if (barbers.isError) {
    return (
      <Screen>
        <ErrorState onRetry={() => void barbers.refetch()} />
      </Screen>
    );
  }
  const existing = barbers.data.find((b) => b.id === id);
  if (!isNew && !existing) {
    return (
      <Screen>
        <EmptyState title="That barber could not be found." />
      </Screen>
    );
  }
  return <BarberForm key={id} existing={existing} />;
}

function BarberForm({ existing }: { existing: AdminBarber | undefined }) {
  const save = useSaveBarber();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const { control, handleSubmit, formState } = useForm<z.input<typeof barberSchema>>({
    resolver: zodResolver(barberSchema),
    defaultValues: {
      displayName: existing?.displayName ?? '',
      bio: existing?.bio ?? '',
      isActive: existing?.isActive ?? true,
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    setSaved(false);
    try {
      const id = await save.mutateAsync({
        id: existing?.id ?? null,
        input: {
          displayName: values.displayName.trim(),
          bio: values.bio.trim() || null,
          isActive: values.isActive,
        },
      });
      if (existing) {
        setSaved(true);
      } else {
        // Next: their weekly hours, so they become bookable.
        router.replace(`/admin/barbers/${id}/hours`);
      }
    } catch {
      setError('Could not save the barber. Please try again.');
    }
  });

  return (
    <Screen>
      <Stack.Screen options={{ title: existing ? existing.displayName : 'New barber' }} />
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      {saved ? <FormMessage tone="success">Saved.</FormMessage> : null}
      <ControlledField control={control} name="displayName" label="Name shown to customers" />
      <ControlledField control={control} name="bio" label="Short bio (optional)" multiline />
      <Controller
        control={control}
        name="isActive"
        render={({ field }) => (
          <ToggleRow label="Bookable" value={field.value} onValueChange={field.onChange} />
        )}
      />
      <Button
        title={existing ? 'Save' : 'Save and set hours'}
        onPress={() => void onSubmit()}
        loading={formState.isSubmitting}
      />

      {existing ? (
        <>
          <SectionTitle>Schedule</SectionTitle>
          <Card
            onPress={() => router.push(`/admin/barbers/${existing.id}/hours`)}
            accessibilityLabel="Working hours"
          >
            <ThemedText type="smallBold">Working hours</ThemedText>
            <ThemedText themeColor="textSecondary">Weekly hours, in 30-minute steps</ThemedText>
          </Card>
          <Card
            onPress={() => router.push(`/admin/barbers/${existing.id}/time-off`)}
            accessibilityLabel="Time off"
          >
            <ThemedText type="smallBold">Time off</ThemedText>
            <ThemedText themeColor="textSecondary">Breaks, days off, holidays</ThemedText>
          </Card>
          <SectionTitle>Login</SectionTitle>
          {existing.profileId ? (
            <ThemedText themeColor="textSecondary">
              This barber has a login and sees their own schedule in the app.
            </ThemedText>
          ) : (
            <InviteForm barberId={existing.id} />
          )}
        </>
      ) : null}
    </Screen>
  );
}

function InviteForm({ barberId }: { barberId: string }) {
  const invite = useInviteBarber();
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  async function onInvite() {
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      setMessage({ tone: 'error', text: INVITE_ERRORS.INVALID_EMAIL });
      return;
    }
    setMessage(null);
    try {
      const result = await invite.mutateAsync({ barberId, email: parsed.data });
      setMessage({
        tone: 'success',
        text: result.invited
          ? `Invitation sent to ${parsed.data}. Once they've accepted it, they open the app, tap "Forgot password?" and choose a password.`
          : `${parsed.data} already had an account. It is now linked to this barber: they sign in as usual.`,
      });
    } catch (e) {
      const code = bookingErrorCode(e) ?? (e instanceof Error ? e.message : '');
      setMessage({
        tone: 'error',
        text: INVITE_ERRORS[code] ?? 'Could not send the invitation. Please try again.',
      });
    }
  }

  return (
    <>
      <ThemedText themeColor="textSecondary">
        Invite the barber by email so they can sign in and see their schedule.
      </ThemedText>
      {message ? <FormMessage tone={message.tone}>{message.text}</FormMessage> : null}
      <TextField
        label="Barber's email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
      />
      <Button
        title="Send invitation"
        variant="secondary"
        loading={invite.isPending}
        onPress={() => void onInvite()}
      />
    </>
  );
}
