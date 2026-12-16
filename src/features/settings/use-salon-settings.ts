import { useQuery } from '@tanstack/react-query';

import { queryKeys } from '@/lib/query-keys';

import { fetchSalonSettings } from './api';

/** Salon settings, cached. Read at start-up; display only (the DB is the authority). */
export function useSalonSettings() {
  return useQuery({
    queryKey: queryKeys.settings,
    queryFn: fetchSalonSettings,
    staleTime: 5 * 60_000,
  });
}
