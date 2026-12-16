import { Tabs } from 'expo-router/js-tabs';

import { tabIcon } from '@/components/tab-icon';

export default function AdminLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }}>
      <Tabs.Screen
        name="(today)"
        options={{ title: 'Today', tabBarIcon: tabIcon('calendar', 'today') }}
      />
      <Tabs.Screen
        name="services"
        options={{ title: 'Services', tabBarIcon: tabIcon('scissors', 'content_cut') }}
      />
      <Tabs.Screen
        name="barbers"
        options={{ title: 'Barbers', tabBarIcon: tabIcon('person.2', 'group') }}
      />
      <Tabs.Screen
        name="settings"
        options={{ title: 'Settings', tabBarIcon: tabIcon('gearshape', 'settings') }}
      />
      <Tabs.Screen
        name="account"
        options={{ title: 'Account', tabBarIcon: tabIcon('person.crop.circle', 'person') }}
      />
    </Tabs>
  );
}
