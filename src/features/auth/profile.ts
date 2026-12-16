import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';

import { unwrap } from '@/lib/api-error';
import { queryKeys } from '@/lib/query-keys';
import { supabase } from '@/lib/supabase';

export type Profile = { fullName: string; phone: string | null };

/** Phone is optional, but barbers use it to reach customers, so keep it dialable. */
export const profileSchema = z.object({
  fullName: z.string().trim().min(1, 'Please enter your name.').max(100),
  phone: z
    .string()
    .trim()
    .refine((v) => v === '' || /^\+?[0-9 ()-]{6,20}$/.test(v), {
      message: 'Please enter a valid phone number.',
    }),
});
export type ProfileValues = z.infer<typeof profileSchema>;

export async function fetchProfile(userId: string): Promise<Profile> {
  const row = unwrap(
    await supabase.from('profiles').select('full_name, phone').eq('id', userId).single(),
  );
  return { fullName: row.full_name, phone: row.phone };
}

/** RLS allows users to update only their own name and phone (column grant). */
export async function updateProfile(userId: string, values: ProfileValues): Promise<void> {
  unwrap(
    await supabase
      .from('profiles')
      .update({ full_name: values.fullName, phone: values.phone === '' ? null : values.phone })
      .eq('id', userId)
      .select('id')
      .single(),
  );
}

export function useProfile(userId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.profile(userId ?? ''),
    queryFn: () => fetchProfile(userId!),
    enabled: Boolean(userId),
  });
}

export function useUpdateProfile(userId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (values: ProfileValues) => updateProfile(userId, values),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.profile(userId) }),
  });
}
