import { Tabs } from 'expo-router/js-tabs';

import { tabIcon } from '@/components/tab-icon';

export default function BarberLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }}>
      <Tabs.Screen
        name="(schedule)"
        options={{ title: 'Schedule', tabBarIcon: tabIcon('calendar', 'calendar_month') }}
      />
      <Tabs.Screen
        name="account"
        options={{ title: 'Account', tabBarIcon: tabIcon('person.crop.circle', 'person') }}
      />
    </Tabs>
  );
}
