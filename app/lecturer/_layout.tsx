import BottomNavRN from '@/components/lecturer/BottomNavRN';
import { Stack } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function LecturerLayout() {
  const insets = useSafeAreaInsets();

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'fade',
          animationDuration: 200,
          contentStyle: { backgroundColor: 'transparent' },
        }}
      >
        <Stack.Screen name="dashboard" />
        <Stack.Screen name="units" />
        <Stack.Screen name="planner" />
        <Stack.Screen name="profile" />
        <Stack.Screen name="units/[id]" />
        <Stack.Screen name="units/new" />
      </Stack>
      <BottomNavRN />
    </View>
  );
}
