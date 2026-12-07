import { Stack, usePathname, useRouter } from 'expo-router';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import FloatingBottomNav, { BottomNavItem } from '../../components/ui/FloatingBottomNav';

const STUDENT_NAV_ITEMS: BottomNavItem[] = [
  {
    label: 'Home',
    path: '/student/dashboard',
    icon: 'home-outline',
    activeIcon: 'home',
  },
  {
    label: 'Units',
    path: '/student/units',
    icon: 'book-outline',
    activeIcon: 'book',
  },
  {
    label: 'Profile',
    path: '/student/profile',
    icon: 'person-outline',
    activeIcon: 'person',
  },
];

export default function StudentLayout() {
  const router = useRouter();
  const currentPath = usePathname();

  const handleNavigation = (path: string) => {
    if (path === '/student/dashboard') {
      if (currentPath !== path) router.dismissTo('/student/dashboard');
      return;
    }
    if (currentPath !== path) router.navigate(path as any);
  };

  return (
    <View style={styles.container}>
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'fade',
          animationDuration: 200,
          contentStyle: { backgroundColor: 'transparent' },
        }}
      >
        <Stack.Screen name="dashboard" options={{ animation: 'fade', animationDuration: 200 }} />
        <Stack.Screen name="units" options={{ animation: 'fade', animationDuration: 200 }} />
        <Stack.Screen name="alerts" options={{ animation: 'fade', animationDuration: 200 }} />
        <Stack.Screen name="profile" options={{ animation: 'fade', animationDuration: 200 }} />
        <Stack.Screen name="class-rep-activation" options={{ animation: 'fade', animationDuration: 200 }} />
        <Stack.Screen name="planner" options={{ animation: 'fade', animationDuration: 200 }} />
        <Stack.Screen name="unit/[unitId]" options={{ animation: 'fade', animationDuration: 200 }} />
      </Stack>

      <FloatingBottomNav
        items={STUDENT_NAV_ITEMS}
        currentPath={currentPath}
        onNavigate={handleNavigation}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
});
