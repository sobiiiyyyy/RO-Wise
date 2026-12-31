import { Tabs } from 'expo-router/tabs';
import { AppTabBar } from '@/components/layout/AppTabBar';
import { useHasPermission } from '@/features/auth/hooks';

export default function MainTabs() {
  const canCalculate = useHasPermission('calculation:run');
  const canReadStock = useHasPermission('inventory:read');
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <AppTabBar {...props} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="quality" />
      <Tabs.Screen name="plants" />
      <Tabs.Protected guard={canCalculate}>
        <Tabs.Screen name="calc" />
      </Tabs.Protected>
      <Tabs.Protected guard={canReadStock}>
        <Tabs.Screen name="stock" />
      </Tabs.Protected>
    </Tabs>
  );
}
