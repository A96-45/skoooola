import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { LocalRole } from '../services/LocalDatabase';
import { useAuth } from '../context/AuthContext';

interface BlockingAuthModalProps {
  visible: boolean;
  role: LocalRole | null;
  onClose?: () => void;
}

export default function BlockingAuthModal({ visible, role, onClose }: BlockingAuthModalProps) {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<'sign-in' | 'create-account'>('sign-in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const close = () => {
    setError('');
    onClose?.();
  };

  const submit = async () => {
    setError('');
    if (!role) {
      setError('Choose student or lecturer to continue.');
      return;
    }
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    if (mode === 'create-account' && !name.trim()) {
      setError('Enter your name to create an account.');
      return;
    }
    if (password.length < 6) {
      setError('Use a password with at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'create-account') {
        await signUp(name, email, password, role);
      } else {
        await signIn(email, password, role);
      }
    } catch (submitError) {
      const message =
        submitError instanceof Error
          ? submitError.message
          : 'Could not sign in. Please try again.';
      setError(
        message.includes('UNIQUE constraint failed')
          ? 'An account with that email already exists on this device. Sign in instead.'
          : message
      );
    } finally {
      setSubmitting(false);
    }
  };

  const roleLabel = role === 'lecturer' ? 'Lecturer' : 'Student';

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={close}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <TouchableOpacity accessibilityLabel="Close sign in" style={styles.close} onPress={close}>
              <Ionicons name="close" size={22} color="#9ca3af" />
            </TouchableOpacity>
            <View style={styles.icon}>
              <Ionicons name={role === 'lecturer' ? 'school' : 'book'} size={24} color="#00ffd0" />
            </View>
            <Text style={styles.title}>
              {mode === 'sign-in' ? `Sign in as ${roleLabel}` : `Create ${roleLabel.toLowerCase()} account`}
            </Text>
            <Text style={styles.subtitle}>Your account is saved locally on this device.</Text>

            {mode === 'create-account' && (
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Full name"
                placeholderTextColor="#71717a"
                style={styles.input}
                autoCapitalize="words"
                returnKeyType="next"
              />
            )}
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="Email address"
              placeholderTextColor="#71717a"
              style={styles.input}
              autoCapitalize="none"
              keyboardType="email-address"
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="next"
            />
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="Password (at least 6 characters)"
              placeholderTextColor="#71717a"
              style={styles.input}
              secureTextEntry
              autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
              textContentType={mode === 'sign-in' ? 'password' : 'newPassword'}
              returnKeyType="done"
              onSubmitEditing={submit}
            />

            {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}

            <TouchableOpacity style={styles.submit} onPress={submit} disabled={submitting}>
              {submitting ? (
                <ActivityIndicator color="#000000" />
              ) : (
                <Text style={styles.submitText}>
                  {mode === 'sign-in' ? 'Sign in' : 'Create account'}
                </Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setError('');
                setMode(mode === 'sign-in' ? 'create-account' : 'sign-in');
              }}
              disabled={submitting}
              style={styles.toggle}
            >
              <Text style={styles.toggleText}>
                {mode === 'sign-in'
                  ? 'New to Skola? Create an account'
                  : 'Already have an account? Sign in'}
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.82)' },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 20 },
  card: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    backgroundColor: '#0c0c0c',
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  close: { position: 'absolute', right: 16, top: 16, zIndex: 1, padding: 6 },
  icon: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#00ffd018',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  title: { color: '#ffffff', fontSize: 22, fontWeight: '700', marginBottom: 6 },
  subtitle: { color: '#9ca3af', fontSize: 14, marginBottom: 22 },
  input: {
    color: '#ffffff',
    backgroundColor: '#18181b',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#23232a',
    paddingHorizontal: 15,
    paddingVertical: 14,
    marginBottom: 12,
    fontSize: 15,
  },
  error: { color: '#f87171', marginVertical: 4, fontSize: 13 },
  submit: {
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: '#00ffd0',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  submitText: { color: '#000000', fontSize: 16, fontWeight: '700' },
  toggle: { alignItems: 'center', paddingTop: 20, paddingBottom: 4 },
  toggleText: { color: '#00ffd0', fontSize: 14, fontWeight: '600', textAlign: 'center' },
});
