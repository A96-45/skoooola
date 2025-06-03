import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type IconName = keyof typeof Ionicons.glyphMap;

const navigationItems: Array<{
  icon: IconName;
  activeIcon: IconName;
  label: string;
  path: string;
}> = [
  { 
    icon: 'book-outline',
    activeIcon: 'book',
    label: 'Units', 
    path: '/lecturer/units',
  },
  { 
    icon: 'home-outline',
    activeIcon: 'home',
    label: 'Home', 
    path: '/lecturer/dashboard',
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
  }
];

export default function LecturerBottomNavRN() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();

  const isActive = (path: string) => pathname === path;

  return (
    <View style={[
      styles.container,
      { paddingBottom: insets.bottom }
    ]}>
      <View style={styles.content}>
        {navigationItems.map((item, index) => {
          const active = isActive(item.path);
          const isHome = item.label === 'Home';
          
          return (
            <TouchableOpacity
              key={item.path}
              style={[
                styles.navItem,
                isHome && styles.homeItem
              ]}
              onPress={() => router.push(item.path as any)}
            >
              <View style={[
                styles.iconContainer,
                isHome && styles.homeIconContainer
              ]}>
                {active && <View style={[
                  styles.activeBackground,
                  isHome && styles.homeActiveBackground
                ]} />}
                <Ionicons 
                  name={active ? item.activeIcon : item.icon}
                  size={isHome ? 32 : 24}
                  color={active ? "#00ffd0" : "#8E8E93"}
                />
                {active && <View style={styles.activeIndicator} />}
              </View>
              <Text style={[
                styles.navText,
                active && styles.activeText
              ]}>
                {item.label}
              </Text>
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
    bottom: 0,
    left: 0,
    right: 0,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: -4,
    },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
    backgroundColor: '#18181b',
  },
  content: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingTop: 10,
  },
  navItem: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
  },
  homeItem: {
    marginTop: -20,
  },
  iconContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
    width: 48,
    height: 48,
    position: 'relative',
  },
  homeIconContainer: {
    width: 64,
    height: 64,
    backgroundColor: '#18181b',
    borderRadius: 32,
    borderWidth: 4,
    borderColor: '#18181b',
  },
  activeBackground: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 255, 208, 0.1)',
    borderRadius: 24,
  },
  homeActiveBackground: {
    backgroundColor: 'rgba(0, 255, 208, 0.15)',
    borderRadius: 32,
  },
  activeIndicator: {
    position: 'absolute',
    top: -8,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#00ffd0',
  },
  navText: {
    color: '#8E8E93',
    fontSize: 12,
    marginTop: 4,
    fontWeight: '500',
  },
  activeText: {
    color: '#00ffd0',
  },
});
