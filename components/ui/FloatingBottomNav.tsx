import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export interface BottomNavItem {
  label: string;
  path: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
}

interface FloatingBottomNavProps {
  items: BottomNavItem[];
  currentPath: string;
  onNavigate: (path: string) => void;
}

function NavTab({
  item,
  active,
  onPress,
}: {
  item: BottomNavItem;
  active: boolean;
  onPress: () => void;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const activeAnim = useRef(new Animated.Value(active ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(activeAnim, {
      toValue: active ? 1 : 0,
      useNativeDriver: true,
      speed: 22,
      bounciness: 8,
    }).start();
  }, [active, activeAnim]);

  const handlePressIn = () => {
    Animated.spring(scale, {
      toValue: 0.9,
      useNativeDriver: true,
      speed: 32,
      bounciness: 6,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(scale, {
      toValue: 1,
      useNativeDriver: true,
      speed: 24,
      bounciness: 8,
    }).start();
  };

  const iconScale = activeAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.08],
  });

  return (
    <Pressable
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={styles.tabPressable}
      accessibilityRole="tab"
      accessibilityLabel={item.label}
      accessibilityState={{ selected: active }}
    >
      <View style={styles.tabContent}>
        <Animated.View
          style={[
            styles.tabPill,
            active && styles.tabPillActive,
            { transform: [{ scale }] },
          ]}
        >
          <Animated.View style={{ transform: [{ scale: iconScale }] }}>
            <Ionicons
              name={active ? item.activeIcon : item.icon}
              size={21}
              color={active ? '#ffffff' : 'rgba(255, 255, 255, 0.68)'}
            />
          </Animated.View>
        </Animated.View>
        <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{item.label}</Text>
      </View>
    </Pressable>
  );
}

/**
 * Pill-shaped frosted glass floating dock matching Skola's aesthetic.
 * Semi-opaque dark glass keeps icons crisp and visible over scrolling content.
 */
export default function FloatingBottomNav({
  items,
  currentPath,
  onNavigate,
}: FloatingBottomNavProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const dockWidth = Math.min(width - 40, 320);
  const horizontalMargin = (width - dockWidth) / 2;

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        {
          bottom: Math.max(insets.bottom, 12),
          left: horizontalMargin,
          right: horizontalMargin,
        },
      ]}
    >
      <BlurView
        intensity={Platform.OS === 'ios' ? 55 : 40}
        tint="dark"
        style={styles.blurShell}
      >
        <View style={styles.innerBar}>
          {items.map((item) => {
            const active =
              currentPath === item.path ||
              currentPath.startsWith(`${item.path}/`) ||
              (item.path === '/student/units' && currentPath.startsWith('/student/unit/'));
            return (
              <NavTab
                key={item.path}
                item={item}
                active={active}
                onPress={() => onNavigate(item.path)}
              />
            );
          })}
        </View>
      </BlurView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    zIndex: 100,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 20,
    elevation: 16,
  },
  blurShell: {
    borderRadius: 999,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    backgroundColor: 'rgba(20, 26, 34, 0.78)',
  },
  innerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 5,
    paddingHorizontal: 7,
    gap: 6,
  },
  tabPressable: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 54,
  },
  tabContent: { width: '100%', alignItems: 'center', justifyContent: 'center' },
  tabPill: {
    width: '86%',
    height: 34,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabel: { color: 'rgba(255,255,255,0.62)', fontSize: 10, fontWeight: '500', marginTop: 1 },
  tabLabelActive: { color: '#00ffd0', fontWeight: '700' },
  tabPillActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.17)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
});
