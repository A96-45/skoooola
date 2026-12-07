import { BlurView } from 'expo-blur';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';

export default function LecturerActivateScreen() {
  const {
    activateLecturerCode,
    lecturerActivationRequired,
    loading,
    role,
    signOut,
    user,
  } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [succeeded, setSucceeded] = useState(false);
  const [shake] = useState(() => new Animated.Value(0));
  const [successScale] = useState(() => new Animated.Value(0.9));

  useEffect(() => {
    if (loading || submitting || succeeded) return;
    if (role === 'lecturer' && user) {
      router.replace('/lecturer');
    } else if (!lecturerActivationRequired) {
      router.replace('/welcome');
    }
  }, [lecturerActivationRequired, loading, role, submitting, succeeded, user]);

  const reject = (message: string) => {
    setError(message);
    Animated.sequence([
      Animated.timing(shake, { toValue: 1, duration: 55, useNativeDriver: true }),
      Animated.timing(shake, { toValue: -1, duration: 55, useNativeDriver: true }),
      Animated.timing(shake, { toValue: 1, duration: 55, useNativeDriver: true }),
      Animated.timing(shake, { toValue: 0, duration: 55, useNativeDriver: true }),
    ]).start();
  };

  const handleActivate = async () => {
    Keyboard.dismiss();
    setError('');
    if (!code.trim()) {
      reject('Enter the lecturer access code provided to you.');
      return;
    }

    setSubmitting(true);
    try {
      await activateLecturerCode(code.trim());
      setCode('');
      setSucceeded(true);
      Animated.spring(successScale, {
        toValue: 1,
        useNativeDriver: true,
        speed: 18,
        bounciness: 7,
      }).start(({ finished }) => {
        if (finished) router.replace('/lecturer');
      });
    } catch (activationError) {
      setCode('');
      reject(
        activationError instanceof Error
          ? activationError.message
          : 'This code could not be verified. Check it and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    setSubmitting(true);
    try {
      await signOut();
      router.replace('/welcome');
    } catch (signOutError) {
      reject(
        signOutError instanceof Error
          ? signOutError.message
          : 'Could not cancel sign in. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.root}>
      <BlurView intensity={55} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={styles.scrim} />
      <KeyboardAvoidingView
        style={styles.content}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Animated.View
          style={[
            styles.card,
            { transform: [{ translateX: shake.interpolate({ inputRange: [-1, 1], outputRange: [-12, 12] }) }] },
          ]}
        >
          <Animated.View
            style={[
              styles.icon,
              { transform: [{ scale: succeeded ? successScale : 1 }] },
              succeeded && styles.successIcon,
            ]}
          >
            <Text style={[styles.iconGlyph, succeeded && styles.successGlyph]}>
              {succeeded ? '✓' : '✦'}
            </Text>
          </Animated.View>
          <Text style={styles.eyebrow}>LECTURER ACCESS</Text>
          <Text style={styles.title}>
            {succeeded ? 'You’re verified' : 'Verify your lecturer account'}
          </Text>
          <Text style={styles.description}>
            {succeeded
              ? 'Your account is ready. Taking you to your dashboard…'
              : 'Enter the one-time access code assigned to your Google email address.'}
          </Text>

          {!succeeded && (
            <>
              <TextInput
                accessibilityLabel="Lecturer access code"
                autoCapitalize="characters"
                autoCorrect={false}
                editable={!submitting}
                placeholder="Paste access code"
                placeholderTextColor="#73737e"
                selectionColor="#00ffd0"
                style={styles.input}
                value={code}
                onChangeText={(value) => setCode(value.toUpperCase())}
                onSubmitEditing={handleActivate}
                returnKeyType="done"
              />
              {!!error && (
                <Text accessibilityRole="alert" style={styles.error}>
                  {error}
                </Text>
              )}
              <TouchableOpacity
                accessibilityRole="button"
                activeOpacity={0.85}
                disabled={submitting}
                onPress={handleActivate}
                style={styles.submit}
              >
                {submitting ? (
                  <ActivityIndicator color="#050505" />
                ) : (
                  <Text style={styles.submitText}>Verify and continue</Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                disabled={submitting}
                onPress={handleCancel}
                style={styles.cancel}
              >
                <Text style={styles.cancelText}>Cancel and sign out</Text>
              </TouchableOpacity>
            </>
          )}
        </Animated.View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'transparent' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.68)' },
  content: { flex: 1, justifyContent: 'center', padding: 22 },
  card: {
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
    padding: 24,
    borderRadius: 24,
    backgroundColor: '#101014',
    borderColor: '#2a2a31',
    borderWidth: 1,
  },
  icon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
    backgroundColor: '#00ffd019',
  },
  successIcon: { backgroundColor: '#00ffd0' },
  iconGlyph: { color: '#00ffd0', fontSize: 24, fontWeight: '700' },
  successGlyph: { color: '#050505' },
  eyebrow: { color: '#00ffd0', fontSize: 10, fontWeight: '800', letterSpacing: 2, marginBottom: 8 },
  title: { color: '#ffffff', fontSize: 22, fontWeight: '700', marginBottom: 8 },
  description: { color: '#a1a1aa', fontSize: 13, lineHeight: 20, marginBottom: 20 },
  input: {
    height: 52,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#34343c',
    paddingHorizontal: 14,
    color: '#ffffff',
    fontSize: 15,
    letterSpacing: 1,
    marginBottom: 10,
    backgroundColor: '#09090b',
  },
  error: { color: '#f87171', fontSize: 12, marginBottom: 10 },
  submit: {
    minHeight: 50,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#00ffd0',
    marginTop: 4,
  },
  submitText: { color: '#050505', fontSize: 14, fontWeight: '800' },
  cancel: { alignItems: 'center', paddingVertical: 15 },
  cancelText: { color: '#a1a1aa', fontSize: 13, fontWeight: '600' },
});
