import { useAuth } from '@/context/AuthContext';
import { Redirect, type Href } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

export default function IndexRoute() {
  const { user, role, loading, lecturerActivationRequired, callbackError } = useAuth();

  if (loading) {
    return (
      <View style={styles.container}>
        <ActivityIndicator color="#818cf8" />
      </View>
    );
  }

  if (callbackError) {
    return <Redirect href={'/auth/callback' as Href} />;
  }

  if (lecturerActivationRequired) {
    return <Redirect href={'/auth/lecturer-activate' as Href} />;
  }

  if (user && role === 'student') {
    return <Redirect href="/student/dashboard" />;
  }

  if (user && role === 'lecturer') {
    return <Redirect href="/lecturer/dashboard" />;
  }

  return <Redirect href="/welcome" />;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#000',
  },
});
