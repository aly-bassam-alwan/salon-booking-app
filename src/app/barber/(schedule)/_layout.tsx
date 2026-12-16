import { Stack } from 'expo-router';

export default function BarberScheduleLayout() {
  return (
    <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="appointment/[id]" options={{ title: 'Appointment' }} />
    </Stack>
  );
}
