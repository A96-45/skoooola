import { Badge } from '@/components/ui/badge';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const { width } = Dimensions.get('window');

// Schedule data structure
interface ScheduleItem {
  id: string;
  title: string;
  time: string;
  location: string;
  students: number;
  status: 'upcoming' | 'urgent' | 'completed';
}

// Planner data structure
interface PlannerItem {
  id: string;
  title: string;
  description: string;
  date: string;
  time: string;
  type: 'class' | 'meeting' | 'exam' | 'office_hours';
}

const scheduleTabs = ['Today', 'Tomorrow', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

const defaultSchedule: ScheduleItem[] = [
  { 
    id: '1',
    title: 'Introduction to Programming',
    time: '09:00 - 10:30',
    location: 'Room 205',
    students: 45,
    status: 'upcoming'
  },
  { 
    id: '2',
    title: 'Data Structures',
    time: '11:00 - 12:30',
    location: 'Computer Lab',
    students: 32,
    status: 'urgent'
  },
  { 
    id: '3',
    title: 'Database Systems',
    time: '14:00 - 15:30',
    location: 'Room 301',
    students: 38,
    status: 'upcoming'
  }
];

const defaultPlanner: PlannerItem[] = [
  {
    id: '1',
    title: 'Faculty Meeting',
    description: 'Weekly department meeting',
    date: '2025-05-27',
    time: '14:00',
    type: 'meeting'
  },
  {
    id: '2',
    title: 'Final Exam: Programming',
    description: 'CS101 Final Examination',
    date: '2025-05-29',
    time: '09:00',
    type: 'exam'
  },
  {
    id: '3',
    title: 'Student Consultations',
    description: 'Office hours for project discussion',
    date: '2025-05-26',
    time: '15:00',
    type: 'office_hours'
  }
];

const getStatusColor = (status: string) => {
  switch (status) {
    case 'urgent':
      return '#ff7a7a';
    case 'upcoming':
      return '#4de1c1';
    case 'completed':
      return '#b6aaff';
    default:
      return '#b6aaff';
  }
};

export default function LecturerDashboard() {
  const [loading, setLoading] = useState(true);
  const [selectedTab, setSelectedTab] = useState('Today');
  const [schedule, setSchedule] = useState(defaultSchedule);
  const [plannerItems, setPlannerItems] = useState(defaultPlanner);

  useEffect(() => {
    // Simulate async fetch
    setTimeout(() => setLoading(false), 1000);
  }, []);

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#00ffd0" />
        <Text style={styles.loadingText}>Loading...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView style={styles.scrollView} contentContainerStyle={styles.contentContainer} showsVerticalScrollIndicator={false}>
        <Text style={styles.header}>Lecturer Dashboard</Text>
        <Text style={styles.quote}>
          "Education is not the filling of a pail, but the lighting of a fire."
        </Text>

        {/* Schedule Section */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="time-outline" size={20} color="#00ffd0" />
              <Text style={styles.sectionTitle}>Units</Text>
            </View>
            <TouchableOpacity 
              style={styles.sectionButton}
              onPress={() => router.push('/lecturer/units' as any)}
            >
              <Text style={styles.sectionButtonText}>View All Units</Text>
              <Ionicons name="calendar" size={16} color="#00ffd0" />
            </TouchableOpacity>
          </View>

          <ScrollView 
            horizontal 
            showsHorizontalScrollIndicator={false} 
            style={styles.tabsScroll} 
            contentContainerStyle={styles.tabsContainer}
          >
            {scheduleTabs.map((tab) => (
              <TouchableOpacity
                key={tab}
                style={[styles.tab, selectedTab === tab && styles.tabActive]}
                onPress={() => setSelectedTab(tab)}
              >
                <Text style={[styles.tabText, selectedTab === tab && styles.tabTextActive]}>
                  {tab}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <View style={styles.scheduleList}>
            {schedule.length === 0 ? (
              <View style={styles.emptyState}>
                <MaterialCommunityIcons name="coffee" size={48} color="#6b7280" style={{ opacity: 0.5 }} />
                <Text style={styles.emptyStateText}>No units scheduled for this day.</Text>
              </View>
            ) : (
              schedule.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  style={styles.scheduleItem}
                  activeOpacity={0.85}
                  onPress={() => router.push(`/lecturer/units/${item.id}` as any)}
                >
                  <View style={styles.scheduleItemLeft}>
                    <Text style={styles.scheduleItemTitle}>{item.title}</Text>
                    <Text style={styles.scheduleItemTime}>
                      <Ionicons name="time-outline" size={14} color="#00ffd0" /> {item.time}
                      {item.location && ` • ${item.location}`}
                    </Text>
                    <Text style={styles.scheduleItemStudents}>
                      <Ionicons name="people-outline" size={14} color="#0062ff" /> {item.students} students
                    </Text>
                  </View>
                  <Badge 
                    style={{ backgroundColor: 'transparent', borderColor: getStatusColor(item.status), borderWidth: 1 }} 
                    textStyle={{ color: getStatusColor(item.status) }}
                  >
                    {item.status.charAt(0).toUpperCase() + item.status.slice(1)}
                  </Badge>
                </TouchableOpacity>
              ))
            )}
          </View>
        </View>

        {/* Planner Section */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="calendar-outline" size={20} color="#8b5cf6" />
              <Text style={styles.sectionTitle}>My Planner</Text>
            </View>
            <TouchableOpacity 
              style={[styles.sectionButton, { borderColor: '#8b5cf6' }]}
              onPress={() => router.push('/lecturer/planner' as any)}
            >
              <Text style={[styles.sectionButtonText, { color: '#8b5cf6' }]}>Full Planner</Text>
              <Ionicons name="calendar-outline" size={16} color="#8b5cf6" />
            </TouchableOpacity>
          </View>

          <View style={styles.plannerList}>
            {plannerItems.length === 0 ? (
              <View style={styles.emptyState}>
                <Ionicons name="calendar-outline" size={48} color="#6b7280" style={{ opacity: 0.5 }} />
                <Text style={styles.emptyStateText}>No upcoming events</Text>
              </View>
            ) : (
              plannerItems.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  style={styles.plannerItem}
                  activeOpacity={0.85}
                  onPress={() => router.push('/lecturer/planner' as any)}
                >
                  <View style={styles.plannerItemHeader}>
                    <Text style={styles.plannerItemTitle}>{item.title}</Text>
                    <Badge 
                      style={{ backgroundColor: 'transparent', borderColor: '#8b5cf6', borderWidth: 1 }} 
                      textStyle={{ color: '#8b5cf6' }}
                    >
                      {item.type.split('_').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')}
                    </Badge>
                  </View>
                  <Text style={styles.plannerItemDesc}>{item.description}</Text>
                  <Text style={styles.plannerItemTime}>
                    <Ionicons name="calendar" size={14} color="#8b5cf6" /> {item.date}
                    <Ionicons name="time-outline" size={14} color="#8b5cf6" /> {item.time}
                  </Text>
                </TouchableOpacity>
              ))
            )}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { 
    flex: 1, 
    backgroundColor: '#121212',
    position: 'relative'
  },
  scrollView: { 
    flex: 1 
  },
  contentContainer: { 
    padding: 16, 
    paddingBottom: 100 // Added extra padding for bottom navigation
  },
  loadingContainer: { 
    flex: 1, 
    justifyContent: 'center', 
    alignItems: 'center', 
    backgroundColor: '#121212' 
  },
  loadingText: { 
    color: '#00ffd0', 
    marginTop: 10 
  },
  header: { 
    fontSize: 28, 
    fontWeight: 'bold', 
    color: '#fff', 
    marginBottom: 8 
  },
  quote: { 
    color: '#9ca3af', 
    fontStyle: 'italic', 
    marginBottom: 24 
  },
  sectionCard: {
    borderRadius: 16,
    backgroundColor: '#18181b',
    padding: 16,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#23232a',
    overflow: 'hidden',
  },
  sectionHeader: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'space-between', 
    marginBottom: 12 
  },
  sectionTitle: { 
    fontSize: 18, 
    fontWeight: 'bold', 
    color: '#fff', 
    marginLeft: 4 
  },
  sectionButton: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    borderWidth: 1, 
    borderColor: '#23232a', 
    borderRadius: 8, 
    paddingHorizontal: 10, 
    paddingVertical: 4, 
    backgroundColor: '#18181b' 
  },
  sectionButtonText: { 
    color: '#9ca3af', 
    fontSize: 12, 
    fontWeight: 'bold', 
    marginRight: 4 
  },
  tabsScroll: { 
    marginBottom: 12 
  },
  tabsContainer: { 
    flexDirection: 'row', 
    gap: 8 
  },
  tab: { 
    paddingHorizontal: 16, 
    paddingVertical: 8, 
    borderRadius: 8, 
    backgroundColor: '#23232a', 
    marginRight: 8 
  },
  tabActive: { 
    backgroundColor: '#00ffd0' 
  },
  tabText: { 
    color: '#d1d5db', 
    fontSize: 14 
  },
  tabTextActive: { 
    color: '#000', 
    fontWeight: 'bold' 
  },
  scheduleList: { 
    gap: 12 
  },
  scheduleItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    backgroundColor: '#18181b',
    borderColor: '#23232a',
  },
  scheduleItemLeft: { 
    flex: 1 
  },
  scheduleItemTitle: { 
    fontWeight: 'bold', 
    color: '#fff', 
    fontSize: 16, 
    marginBottom: 2 
  },
  scheduleItemTime: { 
    color: '#9ca3af', 
    fontSize: 12, 
    marginBottom: 2 
  },
  scheduleItemStudents: { 
    color: '#9ca3af', 
    fontSize: 12 
  },
  plannerList: { 
    gap: 12 
  },
  plannerItem: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    backgroundColor: '#18181b',
    borderColor: '#23232a',
  },
  plannerItemHeader: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'space-between', 
    marginBottom: 4 
  },
  plannerItemTitle: { 
    fontWeight: 'bold', 
    color: '#fff', 
    fontSize: 16 
  },
  plannerItemDesc: { 
    color: '#9ca3af', 
    fontSize: 12, 
    marginBottom: 4 
  },
  plannerItemTime: { 
    color: '#8b5cf6', 
    fontSize: 12 
  },
  emptyState: { 
    alignItems: 'center', 
    justifyContent: 'center', 
    padding: 32, 
    backgroundColor: '#0c0c0c', 
    borderRadius: 12, 
    borderWidth: 1, 
    borderColor: '#1a1a1a' 
  },
  emptyStateText: { 
    color: '#666666', 
    marginTop: 8, 
    textAlign: 'center' 
  },
});
