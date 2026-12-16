import { Text } from 'react-native';

/**
 * A stand-in for `expo-router` in screen tests:
 *   jest.mock('expo-router', () => require('@/test-utils/router-mock').routerMockModule());
 * `router.*` are jest.fns; <Redirect> and <Link> render their target as text.
 */
export function routerMockModule(params: Record<string, string> = {}) {
  const searchParams = { current: params };
  return {
    router: {
      push: jest.fn(),
      replace: jest.fn(),
      back: jest.fn(),
      dismissTo: jest.fn(),
      dismissAll: jest.fn(),
      navigate: jest.fn(),
      canGoBack: jest.fn(() => true),
    },
    Redirect: ({ href }: { href: string }) => <Text>{`redirect:${href}`}</Text>,
    Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
      <Text accessibilityRole="link" accessibilityHint={String(href)}>
        {children}
      </Text>
    ),
    Stack: { Screen: () => null },
    useLocalSearchParams: () => searchParams.current,
    useFocusEffect: () => {},
    __searchParams: searchParams,
  };
}
