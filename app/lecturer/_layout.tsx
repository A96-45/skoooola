import BottomNavRN from '@/components/lecturer/BottomNavRN';
import { Stack } from 'expo-router';
import React from 'react';
import { View } from 'react-native';

export default function LecturerLayout() {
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
        <Stack.Screen name="confirm-class" />
        <Stack.Screen name="alerts" />
      </Stack>
      <BottomNavRN />
    </View>
  );
}
