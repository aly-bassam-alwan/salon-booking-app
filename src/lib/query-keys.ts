/** All TanStack Query keys in one place, so invalidation can't drift. */
export const queryKeys = {
  settings: ['salon-settings'] as const,
  services: (scope: 'active' | 'all') => ['services', scope] as const,
  barbers: (scope: 'active' | 'all') => ['barbers', scope] as const,
  barber: (id: string) => ['barbers', 'one', id] as const,
  bookingWindow: ['booking-window'] as const,
  availability: ['availability'] as const,
  myAppointments: ['appointments', 'mine'] as const,
  appointment: (id: string) => ['appointments', 'one', id] as const,
  schedule: (date: string, barberId: string | null) =>
    ['schedule', date, barberId ?? 'all'] as const,
  workingHours: (barberId: string) => ['working-hours', barberId] as const,
  timeOff: (barberId: string | null) => ['time-off', barberId ?? 'salon'] as const,
  profile: (userId: string) => ['profile', userId] as const,
};
