import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';

import { Button, FormMessage, FormScreen } from '@/components/form';
import { ThemedText } from '@/components/themed-text';

import { useAuth } from '../auth-provider';
import { ControlledField } from '../controlled-field';
import { profileSchema, useProfile, useUpdateProfile, type ProfileValues } from '../profile';

/** Account tab for every role: name and phone, who is signed in, and sign out. */
export function AccountScreen() {
  const { session, role, signOut } = useAuth();
  const userId = session?.user.id;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSignOut() {
    setBusy(true);
    setError(null);
    try {
      await signOut();
    } catch {
      setError('Could not sign out. Please try again.');
      setBusy(false);
    }
  }

  return (
    <FormScreen title="Account">
      <ThemedText>{session?.user.email}</ThemedText>
      {role ? <ThemedText themeColor="textSecondary">Signed in as {role}</ThemedText> : null}
      {userId ? <ProfileForm userId={userId} /> : null}
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      <Button title="Sign out" variant="secondary" onPress={onSignOut} loading={busy} />
    </FormScreen>
  );
}

function ProfileForm({ userId }: { userId: string }) {
  const profile = useProfile(userId);
  const save = useUpdateProfile(userId);
  const [saved, setSaved] = useState(false);
  const { control, handleSubmit, reset, formState } = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { fullName: '', phone: '' },
  });

  useEffect(() => {
    if (profile.data) {
      reset({ fullName: profile.data.fullName, phone: profile.data.phone ?? '' });
    }
  }, [profile.data, reset]);

  if (profile.isError) {
    return <FormMessage tone="error">Could not load your profile.</FormMessage>;
  }

  const onSubmit = handleSubmit(async (values) => {
    setSaved(false);
    try {
      await save.mutateAsync(values);
      reset(values);
      setSaved(true);
    } catch {
      // shown below via save.isError
    }
  });

  return (
    <>
      <ControlledField control={control} name="fullName" label="Name" autoComplete="name" />
      <ControlledField
        control={control}
        name="phone"
        label="Phone (so the salon can reach you)"
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
      />
      {save.isError ? (
        <FormMessage tone="error">Could not save. Please try again.</FormMessage>
      ) : null}
      {saved && !formState.isDirty ? <FormMessage tone="success">Saved.</FormMessage> : null}
      <Button
        title="Save"
        onPress={onSubmit}
        loading={save.isPending}
        disabled={profile.isPending || !formState.isDirty}
      />
    </>
  );
}
