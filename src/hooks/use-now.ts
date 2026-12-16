import { useEffect, useState } from 'react';

/**
 * The current time, refreshed every `intervalMs`. Keeps "now"-dependent views
 * (lead time, cancel cutoff, upcoming vs past) honest while a screen stays open,
 * without calling Date.now() during render.
 */
export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
