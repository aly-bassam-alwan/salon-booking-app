import { Stack } from 'expo-router';

export default function AdminServicesLayout() {
  return (
    <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
      <Stack.Screen name="index" options={{ title: 'Services' }} />
      <Stack.Screen name="[id]" options={{ title: 'Service' }} />
    </Stack>
  );
}
