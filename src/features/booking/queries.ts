import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { queryKeys } from '@/lib/query-keys';

import {
  bookAppointment,
  fetchAvailabilityData,
  fetchBarbers,
  fetchBookingWindow,
  fetchServices,
} from './api';

export function useServices() {
  return useQuery({ queryKey: queryKeys.services('active'), queryFn: fetchServices });
}

export function useBarbers() {
  return useQuery({ queryKey: queryKeys.barbers('active'), queryFn: fetchBarbers });
}

export function useBookingWindow() {
  return useQuery({ queryKey: queryKeys.bookingWindow, queryFn: fetchBookingWindow });
}

/** Busy times change as people book: keep them fresh. */
export function useAvailabilityData() {
  return useQuery({
    queryKey: queryKeys.availability,
    queryFn: fetchAvailabilityData,
    staleTime: 15_000,
  });
}

export function useBookAppointment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: bookAppointment,
    onSettled: () => {
      // Booked or "just taken": either way the busy times changed.
      void queryClient.invalidateQueries({ queryKey: queryKeys.availability });
      void queryClient.invalidateQueries({ queryKey: queryKeys.myAppointments });
    },
  });
}
