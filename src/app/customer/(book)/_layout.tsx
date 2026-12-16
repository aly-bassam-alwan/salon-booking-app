import { Stack } from 'expo-router';

import { BookingDraftProvider } from '@/features/booking/draft';

/** The booking flow: one draft shared by every step (SPEC §7). */
export default function BookLayout() {
  return (
    <BookingDraftProvider>
      <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
        <Stack.Screen name="index" options={{ title: 'Book a visit' }} />
        <Stack.Screen name="barber" options={{ title: 'Choose a barber' }} />
        <Stack.Screen name="date" options={{ title: 'Choose a day' }} />
        <Stack.Screen name="time" options={{ title: 'Choose a time' }} />
        <Stack.Screen name="confirm" options={{ title: 'Confirm' }} />
        <Stack.Screen name="success" options={{ headerShown: false, gestureEnabled: false }} />
      </Stack>
    </BookingDraftProvider>
  );
}
