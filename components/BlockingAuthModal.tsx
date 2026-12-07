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
  TouchableOpacity,
  View,
} from 'react-native';
import { LocalRole } from '../services/LocalDatabase';
import { useAuth } from '../context/AuthContext';
import { createAuthTraceId, logAuthStage } from '../services/authDiagnostics';

interface BlockingAuthModalProps {
  visible: boolean;
  role: LocalRole | null;
  onClose: () => void;
}

export default function BlockingAuthModal({ visible, role, onClose }: BlockingAuthModalProps) {
  const { signInWithGoogle } = useAuth();
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const close = () => {
    setError('');
    onClose();
  };

  const handleGoogleSubmit = async () => {
    setError('');
    if (!role) {
      setError('Choose Student or Lecturer to continue.');
      return;
    }

    setSubmitting(true);
    const traceId = createAuthTraceId();
    logAuthStage(traceId, 'sign_in_submission', 'started', { role });
    try {
      await signInWithGoogle(role, traceId);
      onClose();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Could not sign in with Google. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={close}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <TouchableOpacity
              accessibilityLabel="Close sign in"
              style={styles.close}
              onPress={close}
              disabled={submitting}
            >
              <Ionicons name="close" size={22} color="#9ca3af" />
            </TouchableOpacity>
            <View style={styles.icon}>
              <Ionicons
                name={role === 'lecturer' ? 'school' : 'book'}
                size={24}
                color="#00ffd0"
              />
            </View>
            <Text style={styles.title}>
              {role === 'lecturer' ? 'Lecturer sign in' : 'Student sign in'}
            </Text>
            <Text style={styles.subtitle}>
              Continue securely with your Google account.
            </Text>

            {!!error && (
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
            )}

            <TouchableOpacity
              style={styles.submit}
              onPress={handleGoogleSubmit}
              disabled={submitting || !role}
              activeOpacity={0.85}
            >
              {submitting ? (
                <ActivityIndicator color="#000000" />
              ) : (
                <View style={styles.buttonContent}>
                  <Ionicons name="logo-google" size={19} color="#000000" />
                  <Text style={styles.submitText}>Continue with Google</Text>
                </View>
              )}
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
    marginBottom: 16,
  },
  title: { color: '#ffffff', fontSize: 22, fontWeight: '700', marginBottom: 6 },
  subtitle: { color: '#9ca3af', fontSize: 13, marginBottom: 18, lineHeight: 19 },
  error: { color: '#f87171', marginVertical: 6, fontSize: 13 },
  submit: {
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: '#00ffd0',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  submitText: { color: '#000000', fontSize: 15, fontWeight: '700' },
});
