import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/features/auth/auth-provider';
import { queryKeys } from '@/lib/query-keys';

import { cancelAppointment, fetchAppointment, fetchMyAppointments } from './api';

export function useMyAppointments() {
  const userId = useAuth().session?.user.id;
  return useQuery({
    queryKey: queryKeys.myAppointments,
    queryFn: () => fetchMyAppointments(userId!),
    enabled: Boolean(userId),
  });
}

export function useAppointment(id: string) {
  return useQuery({ queryKey: queryKeys.appointment(id), queryFn: () => fetchAppointment(id) });
}

/** Cancel (customer, barber or admin; the DB decides). Refreshes everything that shows it. */
export function useCancelAppointment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: cancelAppointment,
    onSettled: (_data, _error, id) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.appointment(id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.myAppointments });
      void queryClient.invalidateQueries({ queryKey: queryKeys.availability });
      void queryClient.invalidateQueries({ queryKey: ['schedule'] });
    },
  });
}
