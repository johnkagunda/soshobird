import { router, Tabs } from 'expo-router';
import AnimatedTabBar from '@/components/AnimatedTabBar';
import { useAuth } from '@/providers/AuthProvider';

const ADMIN_EMAIL = 'kagundajohn54@gmail.com';

export default function TabsLayout() {
  const { user } = useAuth();
  const isAdmin = user?.email === ADMIN_EMAIL;

  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <AnimatedTabBar {...props} />}
    >
      <Tabs.Screen name="(home)" />
      <Tabs.Screen name="discover" />
      <Tabs.Screen
        name="plus"
        options={{
          // Hide the tab entirely for non-admins
          href: isAdmin ? undefined : null,
        }}
        listeners={{
          tabPress: (e) => {
            e.preventDefault();
            router.push('/new');
          },
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{ href: user ? undefined : null }}
      />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}
