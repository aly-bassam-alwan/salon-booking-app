import { useQuery } from '@tanstack/react-query';

import { queryKeys } from '@/lib/query-keys';

import { fetchSchedule, fetchStaffAppointment } from './api';

export function useSchedule(date: string | null, barberId: string | null) {
  return useQuery({
    queryKey: queryKeys.schedule(date ?? '', barberId),
    queryFn: () => fetchSchedule(date!, barberId),
    enabled: Boolean(date),
  });
}

export function useStaffAppointment(id: string) {
  return useQuery({
    queryKey: queryKeys.appointment(id),
    queryFn: () => fetchStaffAppointment(id),
  });
}
