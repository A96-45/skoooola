import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as ImagePicker from 'expo-image-picker';
import React, { useState } from 'react';
import {
    Image,
    KeyboardAvoidingView,
    Modal,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View
} from 'react-native';
import { ScheduleDay } from '../../types/schedule';
import { LecturerSearchModal } from './LecturerSearchModal';

interface UnitModalProps {
  visible: boolean;
  onClose: () => void;
  onSave: (unit: {
    id: string;
    title: string;
    code: string;
    description: string;
    lecturer: string;
    schedule: ScheduleDay[];
    university: string;
    room: string;
    imageUrl: string;
    enrollmentId: string;
    lecturerId?: string;
    lecturerEmail?: string;
  }) => void;
}

interface Lecturer {
  id: string;
  name: string;
  email: string;
  department?: string;
}

export function UnitModal({ visible, onClose, onSave }: UnitModalProps) {
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [lecturer, setLecturer] = useState<Lecturer | null>(null);
  const [schedule, setSchedule] = useState<ScheduleDay[]>([]);
  const [university, setUniversity] = useState('');
  const [room, setRoom] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [showDayPicker, setShowDayPicker] = useState(false);
  const [showLecturerSearch, setShowLecturerSearch] = useState(false);
  
  // Time picker states
  const [showStartPicker, setShowStartPicker] = useState(false);
  const [showEndPicker, setShowEndPicker] = useState(false);
  const [selectedDay, setSelectedDay] = useState<ScheduleDay['day']>('Monday');
  const [tempStartTime, setTempStartTime] = useState(new Date());
  const [tempEndTime, setTempEndTime] = useState(new Date());
  const [error, setError] = useState<string | null>(null);

  const days: ScheduleDay['day'][] = [
    'Monday', 'Tuesday', 'Wednesday', 'Thursday',
    'Friday', 'Saturday', 'Sunday'
  ];

  const handleImagePick = async () => {
    try {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permissionResult.granted) {
        alert('Sorry, we need camera roll permissions to select an image.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [16, 9],
        quality: 1,
      });

      if (!result.canceled) {
        setSelectedImage(result.assets[0].uri);
        setImageUrl(result.assets[0].uri);
        setError(null);
      }
    } catch (err) {
      setError('Failed to pick image. Please try again.');
    }
  };

  const handleAddSchedule = () => {
    // Validate times
    if (tempEndTime.getTime() <= tempStartTime.getTime()) {
      setError('End time must be after start time');
      return;
    }

    // Check for schedule conflicts
    const hasConflict = schedule.some(slot => {
      if (slot.day !== selectedDay) return false;
      
      const newStart = tempStartTime.getTime();
      const newEnd = tempEndTime.getTime();
      const existingStart = slot.startTime.getTime();
      const existingEnd = slot.endTime.getTime();

      return (
        (newStart >= existingStart && newStart < existingEnd) ||
        (newEnd > existingStart && newEnd <= existingEnd) ||
        (newStart <= existingStart && newEnd >= existingEnd)
      );
    });

    if (hasConflict) {
      setError('This time slot conflicts with an existing schedule');
      return;
    }

    setSchedule([...schedule, {
      day: selectedDay,
      startTime: tempStartTime,
      endTime: tempEndTime
    }]);
    
    // Reset states
    setTempStartTime(new Date());
    setTempEndTime(new Date());
    setError(null);
  };

  const removeSchedule = (index: number) => {
    setSchedule(schedule.filter((_, i) => i !== index));
    setError(null);
  };

  const validateForm = () => {
    if (!title.trim()) {
      setError('Unit title is required');
      return false;
    }
    if (!code.trim()) {
      setError('Unit code is required');
      return false;
    }
    if (code.trim().length < 3) {
      setError('Unit code should be at least 3 characters');
      return false;
    }
    if (!lecturer) {
      setError('Please select a lecturer');
      return false;
    }
    if (!lecturer.email || !lecturer.email.includes('@')) {
      setError('Lecturer must have a valid email');
      return false;
    }
    if (!lecturer.name) {
      setError('Lecturer name is required');
      return false;
    }
    if (schedule.length === 0) {
      setError('At least one class schedule is required');
      return false;
    }
    if (!university.trim()) {
      setError('University name is required');
      return false;
    }
    if (!room.trim()) {
      setError('Room details are required');
      return false;
    }
    return true;
  };

  const generateEnrollmentId = () => {
    // Generate a 6-character alphanumeric code
    const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let result = '';
    for (let i = 0; i < 6; i++) {
      result += characters.charAt(Math.floor(Math.random() * characters.length));
    }
    return result;
  };

  const handleSave = () => {
    if (!validateForm()) {
      return;
    }

    onSave({
      id: Date.now().toString(),
      title: title.trim(),
      code: code.trim().toUpperCase(),
      description: description.trim(),
      lecturer: lecturer?.name || '',
      lecturerId: lecturer?.id,
      lecturerEmail: lecturer?.email,
      schedule: schedule.map(s => ({
        ...s,
        startTime: new Date(s.startTime),
        endTime: new Date(s.endTime)
      })),
      university: university.trim(),
      room: room.trim(),
      imageUrl: selectedImage || imageUrl,
      enrollmentId: generateEnrollmentId()
    });

    // Reset form
    setTitle('');
    setCode('');
    setDescription('');
    setLecturer(null);
    setSchedule([]);
    setUniversity('');
    setRoom('');
    setImageUrl('');
    setSelectedImage(null);
    setError(null);
    onClose();
  };
  
  const formatTime = (date: Date) => {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.modalContainer}
      >
        <View style={styles.modalContent}>
          <View style={styles.header}>
            <Text style={styles.headerText}>Add New Unit</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <Ionicons name="close" size={24} color="#ffffff" />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.scrollContent}>
            {/* Basic Information */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Basic Information</Text>
              <View style={styles.inputGroup}>
                <Text style={styles.label}>Unit Title *</Text>
                <TextInput
                  style={styles.input}
                  value={title}
                  onChangeText={setTitle}
                  placeholder="e.g. Introduction to Computer Science"
                  placeholderTextColor="#9ca3af"
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.label}>Unit Code *</Text>
                <TextInput
                  style={styles.input}
                  value={code}
                  onChangeText={setCode}
                  placeholder="e.g. CS101"
                  placeholderTextColor="#9ca3af"
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.label}>Description</Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  value={description}
                  onChangeText={setDescription}
                  placeholder="Brief description of the unit"
                  placeholderTextColor="#9ca3af"
                  multiline
                  numberOfLines={3}
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.label}>Lecturer *</Text>
                {lecturer ? (
                  <TouchableOpacity style={styles.selectedLecturer} onPress={() => setShowLecturerSearch(true)}>
                    <View style={styles.lecturerAvatar}>
                      <Text style={styles.avatarText}>{lecturer.name.charAt(0).toUpperCase()}</Text>
                    </View>
                    <View style={styles.lecturerInfo}>
                      <Text style={styles.lecturerName}>{lecturer.name}</Text>
                      <Text style={styles.lecturerEmail}>{lecturer.email}</Text>
                      {lecturer.department && (
                        <Text style={styles.lecturerDepartment}>{lecturer.department}</Text>
                      )}
                    </View>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity 
                    style={styles.addLecturerButton}
                    onPress={() => setShowLecturerSearch(true)}
                  >
                    <Ionicons name="person-add-outline" size={24} color="#00ffd0" />
                    <Text style={styles.addLecturerText}>Select Lecturer</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {/* Schedule Section */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Class Schedule *</Text>
              
              {schedule.map((item, index) => (
                <View key={index} style={styles.scheduleItem}>
                  <View style={styles.scheduleInfo}>
                    <Text style={styles.scheduleDay}>{item.day}</Text>
                    <Text style={styles.scheduleTime}>
                      {formatTime(item.startTime)} - {formatTime(item.endTime)}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => removeSchedule(index)}
                    style={styles.removeButton}
                  >
                    <Ionicons name="close-circle" size={24} color="#ff4444" />
                  </TouchableOpacity>
                </View>
              ))}

              <View style={styles.scheduleControls}>
                <TouchableOpacity 
                  style={styles.dayPickerButton}
                  onPress={() => setShowDayPicker(true)}
                >
                  <Text style={styles.dayPickerButtonText}>{selectedDay}</Text>
                  <Ionicons name="chevron-down" size={20} color="#ffffff" />
                </TouchableOpacity>

                <View style={styles.timePickerContainer}>
                  <TouchableOpacity 
                    style={styles.timePickerButton}
                    onPress={() => setShowStartPicker(true)}
                  >
                    <Ionicons name="time-outline" size={20} color="#00ffd0" />
                    <Text style={styles.timePickerButtonText}>
                      {formatTime(tempStartTime)}
                    </Text>
                  </TouchableOpacity>

                  <Text style={styles.timePickerSeparator}>to</Text>

                  <TouchableOpacity 
                    style={styles.timePickerButton}
                    onPress={() => setShowEndPicker(true)}
                  >
                    <Ionicons name="time-outline" size={20} color="#00ffd0" />
                    <Text style={styles.timePickerButtonText}>
                      {formatTime(tempEndTime)}
                    </Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  style={styles.addScheduleButton}
                  onPress={handleAddSchedule}
                >
                  <Ionicons name="add-circle-outline" size={24} color="#00ffd0" />
                  <Text style={styles.addScheduleButtonText}>Add Time Slot</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Location Section */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Location Details</Text>
              <View style={styles.inputGroup}>
                <Text style={styles.label}>University *</Text>
                <TextInput
                  style={styles.input}
                  value={university}
                  onChangeText={setUniversity}
                  placeholder="e.g. University of Technology"
                  placeholderTextColor="#9ca3af"
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.label}>Room Details *</Text>
                <TextInput
                  style={styles.input}
                  value={room}
                  onChangeText={setRoom}
                  placeholder="e.g. Room 301"
                  placeholderTextColor="#9ca3af"
                />
              </View>
            </View>

            {/* Image Section */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Unit Image</Text>
              <TouchableOpacity
                style={styles.imagePickerButton}
                onPress={handleImagePick}
              >
                {selectedImage ? (
                  <Image
                    source={{ uri: selectedImage }}
                    style={styles.selectedImage}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={styles.imagePickerPlaceholder}>
                    <Ionicons name="image-outline" size={40} color="#00ffd0" />
                    <Text style={styles.imagePickerText}>Choose Cover Image</Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>

            {error && (
              <View style={styles.errorContainer}>
                <Ionicons name="warning" size={20} color="#ff4444" />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}

            <View style={styles.bottomSpacer} />
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity 
              style={[styles.saveButton, !title && styles.saveButtonDisabled]} 
              onPress={handleSave}
              disabled={!title}
            >
              <Text style={styles.saveButtonText}>Create Unit</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>

      {showDayPicker && (
        <View style={styles.dayPickerOverlay}>
          <View style={styles.dayPickerContent}>
            <Text style={styles.dayPickerTitle}>Select Day</Text>
            {days.map((day) => (
              <TouchableOpacity
                key={day}
                style={[
                  styles.dayPickerItem,
                  selectedDay === day && styles.dayPickerItemSelected,
                ]}
                onPress={() => {
                  setSelectedDay(day);
                  setShowDayPicker(false);
                }}
              >
                <Text style={[
                  styles.dayPickerItemText,
                  selectedDay === day && styles.dayPickerItemTextSelected,
                ]}>
                  {day}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      {showStartPicker && (
        <DateTimePicker
          value={tempStartTime}
          mode="time"
          is24Hour={false}
          display="default"
          onChange={(event, date) => {
            setShowStartPicker(false);
            if (date) setTempStartTime(date);
          }}
        />
      )}

      {showEndPicker && (
        <DateTimePicker
          value={tempEndTime}
          mode="time"
          is24Hour={false}
          display="default"
          onChange={(event, date) => {
            setShowEndPicker(false);
            if (date) setTempEndTime(date);
          }}
        />
      )}

      <LecturerSearchModal
        visible={showLecturerSearch}
        onClose={() => setShowLecturerSearch(false)}
        onSelect={(selectedLecturer) => {
          setLecturer(selectedLecturer);
          setShowLecturerSearch(false);
          setError(null);
        }}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalContainer: {
    flex: 1,
  },
  modalContent: {
    flex: 1,
    backgroundColor: '#18181b',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#23232a',
  },
  headerText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#ffffff',
  },
  closeButton: {
    padding: 4,
  },
  scrollContent: {
    flex: 1,
  },
  section: {
    padding: 16,
    gap: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#00ffd0',
  },
  inputGroup: {
    gap: 8,
  },
  label: {
    fontSize: 14,
    color: '#ffffff',
    fontWeight: '500',
  },
  input: {
    backgroundColor: '#ffffff15',
    borderRadius: 12,
    padding: 12,
    color: '#ffffff',
    borderWidth: 1,
    borderColor: '#ffffff20',
    fontSize: 16,
  },
  textArea: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  scheduleItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff10',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  scheduleInfo: {
    flex: 1,
  },
  scheduleDay: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
  scheduleTime: {
    color: '#9ca3af',
    fontSize: 14,
    marginTop: 4,
  },
  removeButton: {
    padding: 4,
  },
  scheduleControls: {
    gap: 12,
  },
  dayPickerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#ffffff15',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#ffffff20',
  },
  dayPickerButtonText: {
    color: '#ffffff',
    fontSize: 16,
  },
  timePickerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  timePickerButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ffffff15',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#ffffff20',
  },
  timePickerButtonText: {
    color: '#ffffff',
    fontSize: 16,
  },
  timePickerSeparator: {
    color: '#9ca3af',
    fontSize: 16,
  },
  addScheduleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#00ffd020',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#00ffd040',
  },
  addScheduleButtonText: {
    color: '#00ffd0',
    fontSize: 16,
    fontWeight: '600',
  },
  imagePickerButton: {
    height: 160,
    backgroundColor: '#ffffff15',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#ffffff20',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedImage: {
    width: '100%',
    height: '100%',
  },
  imagePickerPlaceholder: {
    alignItems: 'center',
    gap: 8,
  },
  imagePickerText: {
    color: '#ffffff',
    fontSize: 16,
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ff444420',
    borderRadius: 12,
    padding: 12,
    marginHorizontal: 16,
    marginTop: 16,
    borderWidth: 1,
    borderColor: '#ff444440',
    gap: 8,
  },
  errorText: {
    color: '#ff4444',
    fontSize: 14,
    flex: 1,
  },
  footer: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: '#23232a',
    backgroundColor: '#18181b',
  },
  saveButton: {
    backgroundColor: '#00ffd0',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
  },
  saveButtonDisabled: {
    opacity: 0.5,
  },
  saveButtonText: {
    color: '#000000',
    fontSize: 16,
    fontWeight: 'bold',
  },
  dayPickerOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  dayPickerContent: {
    backgroundColor: '#18181b',
    borderRadius: 16,
    padding: 16,
    width: '80%',
    maxWidth: 300,
  },
  dayPickerTitle: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 12,
    textAlign: 'center',
  },
  dayPickerItem: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  dayPickerItemSelected: {
    backgroundColor: '#00ffd020',
  },
  dayPickerItemText: {
    color: '#ffffff',
    fontSize: 16,
    textAlign: 'center',
  },
  dayPickerItemTextSelected: {
    color: '#00ffd0',
    fontWeight: 'bold',
  },
  bottomSpacer: {
    height: 16,
  },
  selectedLecturer: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    backgroundColor: '#ffffff10',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#ffffff15',
  },
  lecturerAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#00ffd020',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    color: '#00ffd0',
    fontSize: 18,
    fontWeight: 'bold',
  },
  lecturerInfo: {
    marginLeft: 12,
    flex: 1,
  },
  lecturerName: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '500',
  },
  lecturerEmail: {
    color: '#9ca3af',
    fontSize: 14,
    marginTop: 2,
  },
  lecturerDepartment: {
    color: '#00ffd0',
    fontSize: 12,
    marginTop: 2,
  },
  addLecturerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#00ffd020',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#00ffd040',
  },
  addLecturerText: {
    color: '#00ffd0',
    fontSize: 16,
    fontWeight: '600',
  },
});
