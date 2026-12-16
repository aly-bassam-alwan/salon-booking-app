import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { queryKeys } from '@/lib/query-keys';

import {
  addTimeOff,
  deleteTimeOff,
  fetchAllBarbers,
  fetchAllServices,
  fetchBarberHours,
  fetchTimeOff,
  inviteBarber,
  reorder,
  saveBarber,
  saveService,
  setServiceActive,
  setWorkingHours,
  type BarberInput,
  type HoursRow,
  type Period,
  type ServiceInput,
} from './api';

export function useAllServices() {
  return useQuery({ queryKey: queryKeys.services('all'), queryFn: fetchAllServices });
}

export function useAllBarbers() {
  return useQuery({ queryKey: queryKeys.barbers('all'), queryFn: fetchAllBarbers });
}

export function useBarberHours(barberId: string) {
  return useQuery({
    queryKey: queryKeys.workingHours(barberId),
    queryFn: () => fetchBarberHours(barberId),
  });
}

export function useTimeOff(barberId: string | null, fromIso: string) {
  return useQuery({
    queryKey: queryKeys.timeOff(barberId),
    queryFn: () => fetchTimeOff(barberId, fromIso),
  });
}

/** After any admin change, refresh what customers and staff see too. */
function useInvalidate() {
  const queryClient = useQueryClient();
  return (...keys: (readonly unknown[])[]) => {
    for (const key of keys) void queryClient.invalidateQueries({ queryKey: key });
  };
}

export function useSaveService() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string | null; input: ServiceInput }) =>
      saveService(id, input),
    onSuccess: () => invalidate(['services']),
  });
}

export function useSetServiceActive() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      setServiceActive(id, isActive),
    onSettled: () => invalidate(['services']),
  });
}

export function useReorder(table: 'services' | 'barbers') {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (ids: string[]) => reorder(table, ids),
    onSettled: () => invalidate([table]),
  });
}

export function useSaveBarber() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string | null; input: BarberInput }) => saveBarber(id, input),
    onSuccess: () => invalidate(['barbers'], queryKeys.availability, ['schedule']),
  });
}

export function useInviteBarber() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: inviteBarber, onSuccess: () => invalidate(['barbers']) });
}

export function useSetWorkingHours(barberId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (rows: HoursRow[]) => setWorkingHours(barberId, rows),
    onSuccess: () =>
      invalidate(queryKeys.workingHours(barberId), queryKeys.availability, ['schedule']),
  });
}

export function useAddTimeOff(barberId: string | null) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ periods, reason }: { periods: Period[]; reason: string | null }) =>
      addTimeOff(barberId, periods, reason),
    onSuccess: () => invalidate(['time-off'], queryKeys.availability, ['schedule']),
  });
}

export function useDeleteTimeOff() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: deleteTimeOff,
    onSuccess: () => invalidate(['time-off'], queryKeys.availability, ['schedule']),
  });
}
