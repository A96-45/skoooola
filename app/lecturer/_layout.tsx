import BottomNavRN from '@/components/lecturer/BottomNavRN';
import { useAuth } from '@/context/AuthContext';
import { Redirect, Stack, type Href } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

export default function LecturerLayout() {
  const { user, role, loading, lecturerActivationRequired } = useAuth();

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color="#00ffd0" />
      </View>
    );
  }

  if (!user || role !== 'lecturer') {
    return (
      <Redirect
        href={
          (user && lecturerActivationRequired
            ? '/auth/lecturer-activate'
            : role === 'student'
              ? '/student/dashboard'
              : '/welcome') as Href
        }
      />
    );
  }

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

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#000',
  },
});
