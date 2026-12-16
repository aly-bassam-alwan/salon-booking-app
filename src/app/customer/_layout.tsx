import { Tabs } from 'expo-router/js-tabs';

import { tabIcon } from '@/components/tab-icon';

export default function CustomerLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }}>
      <Tabs.Screen
        name="(book)"
        options={{ title: 'Book', tabBarIcon: tabIcon('scissors', 'content_cut') }}
      />
      <Tabs.Screen
        name="appointments"
        options={{ title: 'My appointments', tabBarIcon: tabIcon('calendar', 'calendar_month') }}
      />
      <Tabs.Screen
        name="account"
        options={{ title: 'Account', tabBarIcon: tabIcon('person.crop.circle', 'person') }}
      />
    </Tabs>
  );
}
