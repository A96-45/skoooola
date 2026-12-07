import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import React, { useCallback, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { useApi } from '../../context/ApiContext';

type PlannerSourceItem = {
  id: string;
  title: string;
  description: string;
  date: string;
  time: string;
  type: 'lesson' | 'assignment' | 'exam' | 'study';
};

interface PlannerEvent {
  id: string;
  title: string;
  description: string;
  date: string;
  time: string;
  type: 'class' | 'meeting' | 'exam' | 'office_hours' | 'personal';
}

const typeColors = {
  class: '#00ffd0',
  meeting: '#8b5cf6',
  exam: '#ff7a7a',
  office_hours: '#4de1c1',
  personal: '#ffcb6b',
};

export default function LecturerPlannerPage() {
  const api = useApi();
  const [liveEvents, setLiveEvents] = useState<PlannerEvent[]>([]);
  const [customEvents, setCustomEvents] = useState<PlannerEvent[]>([]);
  const [modalVisible, setModalVisible] = useState(false);
  const [newEvent, setNewEvent] = useState<Partial<PlannerEvent>>({ type: 'personal' });
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const applyPlannerItems = useCallback((items: PlannerSourceItem[]) => {
    const mapped: PlannerEvent[] = items.map((item) => ({
      id: item.id,
      title: item.title,
      description: item.description,
      date: item.date,
      time: item.time,
      type:
        item.type === 'exam'
          ? 'exam'
          : item.type === 'lesson'
          ? 'class'
          : 'office_hours',
    }));
    setLiveEvents(mapped);
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoadError(null);
      void (async () => {
        try {
          const cached = await api.fetchCachedPlanner();
          if (cached && active) applyPlannerItems(cached);
        } catch (error) {
          if (active) {
            setLoadError(error instanceof Error ? error.message : 'Could not load saved planner data.');
          }
        }

        try {
          const latest = await api.fetchPlanner();
          if (active) {
            applyPlannerItems(latest);
            setLoadError(null);
          }
        } catch (error) {
          if (active) {
            setLoadError(error instanceof Error ? error.message : 'Could not refresh the planner.');
          }
        }
      })();
      return () => {
        active = false;
      };
    }, [api, applyPlannerItems])
  );

  const events = [...liveEvents, ...customEvents];

  const handleAddEvent = () => {
    if (!newEvent.title || !newEvent.date || !newEvent.time) return;
    setCustomEvents((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        title: newEvent.title!,
        description: newEvent.description || '',
        date: newEvent.date!,
        time: newEvent.time!,
        type: newEvent.type || 'personal',
      },
    ]);
    setModalVisible(false);
    setNewEvent({ type: 'personal' });
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>My Planner</Text>
        <TouchableOpacity style={styles.addButton} onPress={() => setModalVisible(true)}>
          <Ionicons name="add-circle" size={28} color="#00ffd0" />
          <Text style={styles.addButtonText}>Add Event</Text>
        </TouchableOpacity>
      </View>
      {loadError && (
        <Text style={{ color: '#fca5a5', paddingHorizontal: 20, paddingBottom: 10 }}>
          Showing saved events where available. Refresh failed: {loadError}
        </Text>
      )}
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {events.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="calendar-outline" size={64} color="#9ca3af" />
            <Text style={styles.emptyStateText}>No events planned yet</Text>
            <Text style={styles.emptyStateSubtext}>Add events to organize your schedule</Text>
          </View>
        ) : (
          events.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)).map(event => (
            <View key={event.id} style={styles.eventCard}>
              <View style={styles.eventHeader}>
                <Ionicons name="calendar" size={20} color={typeColors[event.type]} style={{ marginRight: 8 }} />
                <Text style={[styles.eventTitle, { color: typeColors[event.type] }]}>{event.title}</Text>
                <View style={[styles.eventTypeBadge, { borderColor: typeColors[event.type] }]}> 
                  <Text style={{ color: typeColors[event.type], fontWeight: 'bold', fontSize: 12 }}>{event.type.replace('_', ' ').toUpperCase()}</Text>
                </View>
              </View>
              <Text style={styles.eventDesc}>{event.description}</Text>
              <View style={styles.eventInfoRow}>
                <Ionicons name="calendar-outline" size={16} color="#8b5cf6" />
                <Text style={styles.eventInfoText}>{event.date}</Text>
                <Ionicons name="time-outline" size={16} color="#8b5cf6" style={{ marginLeft: 12 }} />
                <Text style={styles.eventInfoText}>{event.time}</Text>
              </View>
            </View>
          ))
        )}
      </ScrollView>
      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Add New Event</Text>
            <TextInput
              style={styles.input}
              placeholder="Title"
              placeholderTextColor="#9ca3af"
              value={newEvent.title || ''}
              onChangeText={text => setNewEvent({ ...newEvent, title: text })}
            />
            <TextInput
              style={styles.input}
              placeholder="Description"
              placeholderTextColor="#9ca3af"
              value={newEvent.description || ''}
              onChangeText={text => setNewEvent({ ...newEvent, description: text })}
            />
            <TouchableOpacity
              style={styles.input}
              onPress={() => setShowDatePicker(true)}
            >
              <Text style={{ color: newEvent.date ? '#fff' : '#9ca3af' }}>
                {newEvent.date ? `Date: ${newEvent.date}` : 'Select Date'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.input}
              onPress={() => setShowTimePicker(true)}
            >
              <Text style={{ color: newEvent.time ? '#fff' : '#9ca3af' }}>
                {newEvent.time ? `Time: ${newEvent.time}` : 'Select Time'}
              </Text>
            </TouchableOpacity>
            {showDatePicker && (
              <DateTimePicker
                value={newEvent.date ? new Date(newEvent.date + 'T00:00:00') : new Date()}
                mode="date"
                display="default"
                onChange={(event, selectedDate) => {
                  setShowDatePicker(false);
                  if (selectedDate) {
                    const yyyy = selectedDate.getFullYear();
                    const mm = String(selectedDate.getMonth() + 1).padStart(2, '0');
                    const dd = String(selectedDate.getDate()).padStart(2, '0');
                    setNewEvent({ ...newEvent, date: `${yyyy}-${mm}-${dd}` });
                  }
                }}
              />
            )}
            {showTimePicker && (
              <DateTimePicker
                value={newEvent.time ? new Date(`1970-01-01T${newEvent.time}:00`) : new Date()}
                mode="time"
                display="default"
                onChange={(event, selectedTime) => {
                  setShowTimePicker(false);
                  if (selectedTime) {
                    const hh = String(selectedTime.getHours()).padStart(2, '0');
                    const min = String(selectedTime.getMinutes()).padStart(2, '0');
                    setNewEvent({ ...newEvent, time: `${hh}:${min}` });
                  }
                }}
              />
            )}
            <View style={styles.typeRow}>
              {(['class', 'meeting', 'exam', 'office_hours', 'personal'] as const).map(type => (
                <TouchableOpacity
                  key={type}
                  style={[styles.typeBadge, newEvent.type === type && { backgroundColor: typeColors[type] + '22', borderColor: typeColors[type] }]}
                  onPress={() => setNewEvent({ ...newEvent, type })}
                >
                  <Text style={{ color: typeColors[type], fontWeight: 'bold', fontSize: 12 }}>{type.replace('_', ' ').toUpperCase()}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setModalVisible(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={handleAddEvent}>
                <Text style={styles.saveBtnText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#18181b',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    paddingBottom: 0,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#ffffff',
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#23232a',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  addButtonText: {
    color: '#00ffd0',
    fontWeight: 'bold',
    marginLeft: 6,
    fontSize: 14,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 100,
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    marginTop: '30%',
  },
  emptyStateText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#ffffff',
  },
  emptyStateSubtext: {
    fontSize: 16,
    color: '#9ca3af',
    textAlign: 'center',
    marginBottom: 20,
  },
  eventCard: {
    backgroundColor: '#23232a',
    borderRadius: 14,
    padding: 16,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: '#2d2d36',
    shadowColor: '#00ffd0',
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  eventHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  eventTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    flex: 1,
  },
  eventTypeBadge: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginLeft: 8,
  },
  eventDesc: {
    color: '#9ca3af',
    fontSize: 14,
    marginBottom: 8,
  },
  eventInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  eventInfoText: {
    color: '#8b5cf6',
    fontSize: 13,
    marginLeft: 4,
    marginRight: 8,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: '#23232a',
    borderRadius: 16,
    padding: 24,
    width: '90%',
    maxWidth: 400,
    shadowColor: '#00ffd0',
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#00ffd0',
    marginBottom: 12,
    textAlign: 'center',
  },
  input: {
    backgroundColor: '#18181b',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#2d2d36',
    color: '#fff',
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 10,
    fontSize: 15,
  },
  typeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  typeBadge: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginRight: 4,
    backgroundColor: 'transparent',
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 8,
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#18181b',
    borderWidth: 1,
    borderColor: '#23232a',
  },
  cancelBtnText: {
    color: '#9ca3af',
    fontWeight: 'bold',
  },
  saveBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#00ffd0',
  },
  saveBtnText: {
    color: '#000',
    fontWeight: 'bold',
  },
});
