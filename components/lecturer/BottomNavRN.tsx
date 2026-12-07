import { usePathname, useRouter } from 'expo-router';
import React from 'react';
import FloatingBottomNav, { BottomNavItem } from '../ui/FloatingBottomNav';

const LECTURER_NAV_ITEMS: BottomNavItem[] = [
  {
    label: 'Home',
    path: '/lecturer/dashboard',
    icon: 'home-outline',
    activeIcon: 'home',
  },
  {
    label: 'Courses',
    path: '/lecturer/units',
    icon: 'book-outline',
    activeIcon: 'book',
  },
  {
    label: 'Profile',
    path: '/lecturer/profile',
    icon: 'person-outline',
    activeIcon: 'person',
  },
];

export default function BottomNavRN() {
  const router = useRouter();
  const pathname = usePathname();

  return (
    <FloatingBottomNav
      items={LECTURER_NAV_ITEMS}
      currentPath={pathname}
      onNavigate={(path) => {
        if (path === '/lecturer/dashboard') {
          if (pathname !== path) router.dismissTo('/lecturer/dashboard');
          return;
        }
        if (pathname !== path) router.navigate(path as any);
      }}
    />
  );
}
