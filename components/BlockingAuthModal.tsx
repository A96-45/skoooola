import React from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';

interface BlockingAuthModalProps {
  visible: boolean;
  role: 'student' | 'lecturer' | null;
  onClose?: () => void;
}

const BlockingAuthModal: React.FC<BlockingAuthModalProps> = ({ visible, role, onClose }) => {
  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.modalContent}>
          <Text style={styles.subtitle}>
            {role === 'student' && 'Sign in to access your student dashboard'}
            {role === 'lecturer' && 'Sign in to access your lecturer dashboard'}
            {!role && 'Sign in to continue'}
          </Text>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: '#1f2937',
    borderRadius: 16,
    padding: 24,
    width: '85%',
    maxWidth: 340,
    alignItems: 'center',
  },
  subtitle: {
    fontSize: 16,
    color: '#9ca3af',
    textAlign: 'center',
    marginBottom: 24,
  },
});

export default BlockingAuthModal;
