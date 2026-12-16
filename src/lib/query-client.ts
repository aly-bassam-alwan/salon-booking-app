import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query';
import { AppState, Platform } from 'react-native';

/** One QueryClient for the app. Tests create their own with `createQueryClient({ test: true })`. */
export function createQueryClient(options: { test?: boolean } = {}): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: options.test ? false : 2,
        staleTime: 30_000,
        gcTime: options.test ? Infinity : 5 * 60_000,
      },
      mutations: { retry: false, gcTime: options.test ? Infinity : 5 * 60_000 },
    },
  });
}

let wired = false;

/**
 * React Native has no window focus/online events: refetch stale queries when
 * the app comes back to the foreground (TanStack Query RN guidance).
 */
export function wireReactNativeFocus(): void {
  if (wired || Platform.OS === 'web') return;
  wired = true;
  AppState.addEventListener('change', (state) => {
    focusManager.setFocused(state === 'active');
  });
  onlineManager.setOnline(true);
}
