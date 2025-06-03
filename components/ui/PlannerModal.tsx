import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import React, { useState } from 'react';
import {
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View
} from 'react-native';

interface PlannerModalProps {
  visible: boolean;
  onClose: () => void;
  onSave: (task: { title: string; time: string; description: string }) => void;
}

export function PlannerModal({ visible, onClose, onSave }: PlannerModalProps) {
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('');
  const [description, setDescription] = useState('');

  const handleSave = () => {
    if (title.trim() && time.trim()) {
      onSave({ title, time, description });
      setTitle('');
      setTime('');
      setDescription('');
      onClose();
    }
  };

  if (!visible) return null;

  return (
    <View style={styles.container}>
      <BlurView intensity={15} tint="dark" style={styles.card}>
        <View style={styles.content}>
          <TextInput
            style={styles.titleInput}
            placeholder="What's your task?"
            placeholderTextColor="#9ca3af"
            value={title}
            onChangeText={setTitle}
          />

          <View style={styles.timeContainer}>
            <Ionicons name="time-outline" size={20} color="#00ffd0" />
            <TextInput
              style={styles.timeInput}
              placeholder="Time (e.g. 2:30 PM)"
              placeholderTextColor="#9ca3af"
              value={time}
              onChangeText={setTime}
            />
          </View>

          <TextInput
            style={styles.descriptionInput}
            placeholder="Add details (optional)"
            placeholderTextColor="#9ca3af"
            value={description}
            onChangeText={setDescription}
            multiline
            numberOfLines={2}
          />

          <View style={styles.buttons}>
            <TouchableOpacity 
              style={[styles.button, styles.cancelButton]} 
              onPress={onClose}
            >
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={[styles.button, styles.saveButton]} 
              onPress={handleSave}
            >
              <Text style={styles.saveButtonText}>Save</Text>
            </TouchableOpacity>
          </View>
        </View>
      </BlurView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 24,
    left: 16,
    right: 16,
  },
  card: {
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#ffffff20',
    backgroundColor: '#1a1a1a',
  },
  content: {
    padding: 16,
    gap: 16,
    backgroundColor: '#1a1a1aee',
  },
  titleInput: {
    fontSize: 18,
    color: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#ffffff30',
    paddingVertical: 8,
    backgroundColor: '#ffffff10',
    borderRadius: 8,
    paddingHorizontal: 12,
  },
  timeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#ffffff30',
    paddingVertical: 8,
    backgroundColor: '#ffffff10',
    borderRadius: 8,
    paddingHorizontal: 12,
  },
  timeInput: {
    flex: 1,
    fontSize: 16,
    color: '#ffffff',
  },
  descriptionInput: {
    fontSize: 16,
    color: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#ffffff30',
    paddingVertical: 8,
    backgroundColor: '#ffffff10',
    borderRadius: 8,
    paddingHorizontal: 12,
    minHeight: 80,
  },
  buttons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 8,
  },
  button: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
    minWidth: 100,
  },
  cancelButton: {
    backgroundColor: '#ffffff20',
  },
  saveButton: {
    backgroundColor: '#00ffd0',
  },
  cancelButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '500',
    textAlign: 'center',
  },
  saveButtonText: {
    color: '#000000',
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
}); 