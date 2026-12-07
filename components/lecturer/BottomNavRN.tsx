import { usePathname, useRouter, type Href } from 'expo-router';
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
    icon: 'school-outline',
    activeIcon: 'school',
  },
  {
    label: 'Profile',
    path: '/lecturer/profile',
    icon: 'person-circle-outline',
    activeIcon: 'person-circle',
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
        if (pathname !== path) router.replace(path as Href);
      }}
    />
  );
}
