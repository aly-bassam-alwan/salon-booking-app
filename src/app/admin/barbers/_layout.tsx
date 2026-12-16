import { Stack } from 'expo-router';

export default function AdminBarbersLayout() {
  return (
    <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
      <Stack.Screen name="index" options={{ title: 'Barbers' }} />
      <Stack.Screen name="[id]/index" options={{ title: 'Barber' }} />
      <Stack.Screen name="[id]/hours" options={{ title: 'Working hours' }} />
      <Stack.Screen name="[id]/time-off" options={{ title: 'Time off' }} />
    </Stack>
  );
}
