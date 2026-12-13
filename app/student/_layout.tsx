import { Stack, usePathname, useRouter, type Href } from 'expo-router';
import React, { useEffect, useRef } from 'react';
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
    label: 'Courses',
    path: '/student/units',
    icon: 'school-outline',
    activeIcon: 'school',
  },
  {
    label: 'Profile',
    path: '/student/profile',
    icon: 'person-circle-outline',
    activeIcon: 'person-circle',
  },
];

export default function StudentLayout() {
  const router = useRouter();
  const currentPath = usePathname();
  const navigationTarget = useRef(currentPath);
  const pendingTarget = useRef<string | null>(null);

  useEffect(() => {
    if (pendingTarget.current && currentPath === pendingTarget.current) {
      pendingTarget.current = null;
    } else if (pendingTarget.current) {
      return;
    }
    navigationTarget.current = currentPath;
  }, [currentPath]);

  const handleNavigation = (path: string) => {
    if (navigationTarget.current === path) return;
    navigationTarget.current = path;
    pendingTarget.current = path;
    router.replace(path as Href);
  };

  return (
    <View style={styles.container}>
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'none',
          contentStyle: { backgroundColor: 'transparent' },
        }}
      >
        <Stack.Screen name="dashboard" />
        <Stack.Screen name="units" />
        <Stack.Screen name="alerts" />
        <Stack.Screen name="profile" />
        <Stack.Screen name="class-rep-activation" />
        <Stack.Screen name="planner" />
        <Stack.Screen name="unit/[unitId]" />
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
