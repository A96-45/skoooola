import { router } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useAuth } from '../../context/AuthContext';

export default function AuthCallbackScreen() {
  const { callbackError, clearCallbackError, loading, signOut } = useAuth();

  if (callbackError) {
    return (
      <View style={styles.container}>
        <Text accessibilityRole="alert" style={styles.errorText}>
          {callbackError}
        </Text>
        <TouchableOpacity
          style={styles.button}
          onPress={async () => {
            clearCallbackError();
            await signOut();
            router.replace('/welcome');
          }}
        >
          <Text style={styles.buttonText}>Return to sign in</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color="#00ffd0" />
      <Text style={styles.text}>{loading ? 'Restoring your session…' : 'Finishing sign in…'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 14,
  },
  text: { color: '#9ca3af', fontSize: 14, fontWeight: '500' },
  errorText: { color: '#f87171', fontSize: 14, textAlign: 'center', lineHeight: 20 },
  button: {
    marginTop: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#00ffd0',
  },
  buttonText: { color: '#000000', fontWeight: '700', fontSize: 14 },
});
