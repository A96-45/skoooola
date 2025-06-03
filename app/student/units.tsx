import { UnitModal } from '@/components/ui/UnitModal';
import type { ScheduleDay } from '@/types/schedule';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { Clipboard } from 'expo-clipboard';
import React, { useState } from 'react';
import {
  Alert,
  Dimensions,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

interface Unit {
  id: string;
  title: string;
  code: string;
  description: string;
  lecturer: string;
  students?: number;
  schedule: ScheduleDay[];
  university: string;
  room: string;
  color?: string;
  imageUrl?: string;
  enrollmentId: string;
}

const fallbackImage = 'https://placehold.co/400x200/18181b/00ffd0?text=Unit';

export default function UnitsScreen() {
  const [showModal, setShowModal] = useState(false);
  const [units, setUnits] = useState<Unit[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isEnrolling, setIsEnrolling] = useState(false);

  // Validate enrollment ID format
  const isValidEnrollmentId = (code: string) => {
    return /^[A-Z0-9]{6}$/.test(code);
  };

  const handleSaveUnit = (unitData: Omit<Unit, 'id' | 'students' | 'color'>) => {
    const newUnit: Unit = {
      ...unitData,
      id: Date.now().toString(),
      imageUrl: unitData.imageUrl || fallbackImage,
      color: '#00ffd0',
      students: 0,
    };
    setUnits([newUnit, ...units]);
  };

  const handleEnroll = async (enrollmentId: string) => {
    if (!enrollmentId.trim()) {
      Alert.alert('Error', 'Please enter an enrollment code');
      return;
    }

    if (!isValidEnrollmentId(enrollmentId)) {
      Alert.alert('Invalid Code', 'Enrollment codes should be 6 characters long and contain only uppercase letters and numbers');
      return;
    }

    setIsEnrolling(true);
    try {
      const unit = units.find(u => u.enrollmentId === enrollmentId);
      if (unit) {
        // Check if already enrolled
        const isAlreadyEnrolled = units.some(u => u.id === unit.id);
        if (isAlreadyEnrolled) {
          Alert.alert('Already Enrolled', 'You are already enrolled in this unit');
          return;
        }

        // In a real app, this would make an API call
        Alert.alert('Success', `Successfully enrolled in ${unit.title}`);
        setSearchQuery('');
      } else {
        Alert.alert('Not Found', 'Unit not found. Please check the enrollment code');
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to enroll in unit. Please try again');
    } finally {
      setIsEnrolling(false);
    }
  };

  const handleCopyEnrollmentId = async (enrollmentId: string) => {
    await Clipboard.setStringAsync(enrollmentId);
    Alert.alert('Copied!', 'Enrollment code copied to clipboard');
  };

  return (
    <SafeAreaView style={styles.container}>
      <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />
      
      <View style={styles.header}>
        <Text style={styles.headerTitle}>My Units</Text>
      </View>
      
      {/* Enrollment Search Section */}
      <View style={styles.searchContainer}>
        <TextInput
          style={styles.searchInput}
          value={searchQuery}
          onChangeText={(text) => setSearchQuery(text.toUpperCase())}
          placeholder="Enter enrollment code to join"
          placeholderTextColor="#9ca3af"
          maxLength={6}
          autoCapitalize="characters"
          returnKeyType="go"
          onSubmitEditing={() => searchQuery && handleEnroll(searchQuery)}
        />
        <TouchableOpacity
          style={[
            styles.enrollButton,
            (!searchQuery || isEnrolling) && styles.enrollButtonDisabled
          ]}
          onPress={() => searchQuery && handleEnroll(searchQuery)}
          disabled={!searchQuery || isEnrolling}
        >
          <Text style={styles.enrollButtonText}>
            {isEnrolling ? 'Joining...' : 'Join'}
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView 
        style={styles.content} 
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {units.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="book-outline" size={64} color="#9ca3af" />
            <Text style={styles.emptyStateText}>No units added yet</Text>
            <Text style={styles.emptyStateSubtext}>
              Add a new unit or enter an enrollment code to join
            </Text>
            <TouchableOpacity
              style={styles.addUnitEmptyButton}
              onPress={() => setShowModal(true)}
            >
              <Ionicons name="add-circle-outline" size={24} color="#00ffd0" />
              <Text style={styles.addUnitEmptyButtonText}>Add New Unit</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.grid}>
            {units.map((unit) => (
              <View key={unit.id} style={styles.unitCard}>
                <View style={styles.unitImageWrapper}>
                  <Image
                    source={{ uri: unit.imageUrl || fallbackImage }}
                    style={styles.unitImage}
                    resizeMode="cover"
                  />
                  <View style={styles.unitImageOverlay} />
                  <TouchableOpacity 
                    style={styles.enrollmentBadge}
                    onPress={() => handleCopyEnrollmentId(unit.enrollmentId)}
                  >
                    <View style={styles.enrollmentBadgeContent}>
                      <Text style={styles.enrollmentCode}>{unit.enrollmentId}</Text>
                      <Ionicons name="copy-outline" size={14} color="#00ffd0" />
                    </View>
                  </TouchableOpacity>
                </View>
                <View style={styles.unitCardContent}>
                  <View style={styles.unitCardHeader}>
                    <View style={[styles.unitIconBg, { backgroundColor: unit.color + '20' }]}>
                      <Ionicons name="book" size={20} color={unit.color} />
                    </View>
                    <Text style={styles.unitCode}>{unit.code}</Text>
                    <View style={styles.unitStudents}>
                      <Ionicons name="people" size={16} color="#9ca3af" />
                      <Text style={styles.unitStudentsText}>{unit.students || 0} students</Text>
                    </View>
                  </View>
                  <Text style={styles.unitTitle}>{unit.title}</Text>
                  <Text style={styles.unitDescription}>{unit.description}</Text>
                  <View style={styles.unitScheduleRow}>
                    <Ionicons name="time-outline" size={16} color="#9ca3af" />
                    <Text style={styles.unitScheduleText}>
                      {unit.schedule.map(s => `${s.day} ${formatTime(s.startTime)}-${formatTime(s.endTime)}`).join(', ')}
                    </Text>
                  </View>
                  <Text style={styles.unitLecturer}>
                    Instructor: <Text style={{ color: '#00ffd0' }}>{unit.lecturer}</Text>
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Floating Action Button */}
      <TouchableOpacity
        style={styles.fab}
        onPress={() => setShowModal(true)}
        activeOpacity={0.8}
      >
        <BlurView intensity={100} tint="dark" style={styles.fabBlur}>
          <View style={styles.fabContent}>
            <Ionicons name="add" size={24} color="#000000" />
            <Text style={styles.fabText}>New Unit</Text>
          </View>
        </BlurView>
      </TouchableOpacity>

      <UnitModal
        visible={showModal}
        onClose={() => setShowModal(false)}
        onSave={handleSaveUnit}
      />
    </SafeAreaView>
  );
}

const formatTime = (date: Date) => {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  header: {
    padding: 16,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#ffffff',
  },
  content: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 100, // Extra padding for FAB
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
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
    justifyContent: 'center',
  },
  unitCard: {
    backgroundColor: '#0c0c0c',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#23232a',
    marginBottom: 20,
    width: Dimensions.get('window').width / 1.1,
    overflow: 'hidden',
    shadowColor: '#00ffd0',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  unitImageWrapper: {
    width: '100%',
    height: 140,
    position: 'relative',
    backgroundColor: '#18181b',
  },
  unitImage: {
    width: '100%',
    height: '100%',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  unitImageOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.25)',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  unitCardContent: {
    padding: 16,
  },
  unitCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    justifyContent: 'space-between',
  },
  unitIconBg: {
    padding: 8,
    borderRadius: 10,
    marginRight: 8,
    backgroundColor: '#00ffd020',
  },
  unitCode: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#00ffd0',
    flex: 1,
  },
  unitStudents: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  unitStudentsText: {
    color: '#9ca3af',
    fontSize: 13,
    marginLeft: 2,
  },
  unitTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 4,
  },
  unitDescription: {
    color: '#9ca3af',
    fontSize: 14,
    marginBottom: 8,
  },
  unitScheduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  unitScheduleText: {
    color: '#9ca3af',
    fontSize: 13,
    marginLeft: 4,
  },
  unitLecturer: {
    color: '#9ca3af',
    fontSize: 13,
    marginBottom: 8,
  },
  unitActionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  unitActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#18181b',
    borderRadius: 8,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  unitActionBtnText: {
    color: '#00ffd0',
    fontWeight: 'bold',
    fontSize: 15,
  },
  addUnitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#18181b',
    borderRadius: 12,
    paddingVertical: 14,
    marginHorizontal: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  addUnitButtonText: {
    color: '#00ffd0',
    fontWeight: 'bold',
    fontSize: 16,
  },
  searchContainer: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    marginBottom: 16,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    height: 48,
    backgroundColor: '#18181b',
    borderRadius: 12,
    paddingHorizontal: 16,
    color: '#ffffff',
    borderWidth: 1,
    borderColor: '#23232a',
    fontSize: 16,
  },
  enrollButton: {
    backgroundColor: '#00ffd0',
    borderRadius: 12,
    paddingHorizontal: 16,
    minWidth: 80,
    justifyContent: 'center',
    alignItems: 'center',
  },
  enrollButtonDisabled: {
    opacity: 0.5,
  },
  enrollButtonText: {
    color: '#000000',
    fontSize: 16,
    fontWeight: 'bold',
  },
  enrollmentBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: 'rgba(0,0,0,0.85)',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: '#00ffd040',
  },
  enrollmentBadgeContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  enrollmentCode: {
    color: '#00ffd0',
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 1,
  },
  fab: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    overflow: 'hidden',
    borderRadius: 20,
    elevation: 5,
    shadowColor: '#00ffd0',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
  },
  fabBlur: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#ffffff20',
    backgroundColor: '#00ffd0',
  },
  fabContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 20,
    gap: 8,
  },
  fabText: {
    color: '#000000',
    fontSize: 16,
    fontWeight: 'bold',
  },
  addUnitEmptyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#18181b',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#00ffd040',
    marginTop: 12,
  },
  addUnitEmptyButtonText: {
    color: '#00ffd0',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
});