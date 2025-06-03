import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const navItems = [
  {
    icon: 'home-outline',
    activeIcon: 'home',
    label: 'Home',
    path: '/lecturer/dashboard',
  },
  {
    icon: 'book-outline',
    activeIcon: 'book',
    label: 'Units',
    path: '/lecturer/units',
  },
  {
    icon: 'calendar-outline',
    activeIcon: 'calendar',
    label: 'Planner',
    path: '/lecturer/planner',
  },
  {
    icon: 'person-outline',
    activeIcon: 'person',
    label: 'Profile',
    path: '/lecturer/profile',
  },
];

export default function BottomNavRN() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { paddingBottom: insets.bottom || 8 }]}> 
      <View style={styles.row}>
        {navItems.map((item) => {
          const active = pathname === item.path;
          return (
            <TouchableOpacity
              key={item.path}
              style={styles.item}
              onPress={() => router.push(item.path as any)}
              activeOpacity={0.8}
            >
              <Ionicons
                name={active ? (item.activeIcon as any) : (item.icon as any)}
                size={24}
                color={active ? '#00ffd0' : '#8E8E93'}
              />
              <Text style={[styles.label, active && styles.activeLabel]}>{item.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#18181b',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
    zIndex: 100,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    height: 56,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 11,
    color: '#8E8E93',
    marginTop: 2,
  },
  activeLabel: {
    color: '#00ffd0',
    fontWeight: '600',
  },
});
