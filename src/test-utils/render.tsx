import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { BookingDraftProvider, type BookingDraft, emptyDraft } from '@/features/booking/draft';
import type { SalonSettings } from '@/features/settings/api';
import { createQueryClient } from '@/lib/query-client';

/** Renders with a fresh QueryClient (no retries) and, optionally, a booking draft. */
export async function renderWithProviders(
  ui: ReactElement,
  options: { draft?: Partial<BookingDraft> } = {},
) {
  const queryClient = createQueryClient({ test: true });
  const result = await render(
    <QueryClientProvider client={queryClient}>
      <BookingDraftProvider initial={{ ...emptyDraft, ...options.draft }}>
        {ui}
      </BookingDraftProvider>
    </QueryClientProvider>,
  );
  return { ...result, queryClient };
}

/** This salon's settings, as the server returns them. */
export const testSettings: SalonSettings = {
  name: 'Test Salon',
  phone: '+961 1 234 567',
  timezone: 'Asia/Beirut',
  currency: 'USD',
  slotIntervalMinutes: 30,
  bookingWindowDays: 14,
  minLeadMinutes: 60,
  cancellationCutoffMinutes: 120,
  today: '2030-01-07',
};
