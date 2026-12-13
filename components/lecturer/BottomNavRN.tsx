import { usePathname, useRouter, type Href } from 'expo-router';
import React, { useEffect, useRef } from 'react';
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
  const navigationTarget = useRef(pathname);
  const pendingTarget = useRef<string | null>(null);

  useEffect(() => {
    if (pendingTarget.current && pathname === pendingTarget.current) {
      pendingTarget.current = null;
    } else if (pendingTarget.current) {
      return;
    }
    navigationTarget.current = pathname;
  }, [pathname]);

  return (
    <FloatingBottomNav
      items={LECTURER_NAV_ITEMS}
      currentPath={pathname}
      onNavigate={(path) => {
        if (navigationTarget.current === path) return;
        navigationTarget.current = path;
        pendingTarget.current = path;
        router.replace(path as Href);
      }}
    />
  );
}
