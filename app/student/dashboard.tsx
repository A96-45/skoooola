import { Badge } from '@/components/ui/badge';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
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
const LOCAL_STORAGE_KEY = 'STUDENT_TIMETABLE';
const PLANNER_STORAGE_KEY = 'STUDENT_PLANNER_DATA';

const scheduleTabs = ['Today', 'Tomorrow', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const defaultSchedule = [
  { text: 'Introduction to Algorithms', time: '09:00 - 10:30', status: 'upcoming', location: 'Room 205' },
  { text: 'Database Management', time: '11:00 - 12:30', status: 'urgent', location: 'Computer Lab' },
  { text: 'Web Development', time: '14:00 - 15:30', status: 'upcoming', location: 'Room 301' },
];
const defaultAssignments = [
  { id: '1', title: 'Cloud Architecture Design', subject: 'Cloud Computing', deadline: '2025-08-02', status: 'upcoming', progress: 65 },
  { id: '2', title: 'Network Security Analysis', subject: 'Cybersecurity', deadline: '2025-02-11', status: 'urgent', progress: 30 },
  { id: '3', title: 'Database Optimization', subject: 'Database Management', deadline: '2025-02-13', status: 'important', progress: 80 },
];
const defaultPlanner = [
  { id: '1', title: 'Study for Algorithms', description: 'Review chapters 1-3', date: '2025-02-10', time: '18:00', type: 'study', completed: false },
  { id: '2', title: 'Assignment: Cloud Design', description: 'Complete assignment 1', date: '2025-02-11', time: '20:00', type: 'assignment', completed: false },
  { id: '3', title: 'Exam: Databases', description: 'Final exam', date: '2025-02-13', time: '09:00', type: 'exam', completed: false },
];

const getDeadlineStatus = (deadline: string) => {
  const now = new Date();
  const deadlineDate = new Date(deadline);
  const hoursUntilDeadline = (deadlineDate.getTime() - now.getTime()) / (1000 * 60 * 60);
  if (hoursUntilDeadline <= 24) return 'urgent';
  if (hoursUntilDeadline <= 72) return 'important';
  return 'upcoming';
};
const getRemainingTime = (deadline: string) => {
  const now = new Date();
  const deadlineDate = new Date(deadline);
  const hoursUntilDeadline = (deadlineDate.getTime() - now.getTime()) / (1000 * 60 * 60);
  if (hoursUntilDeadline <= 24) {
    const hours = Math.floor(hoursUntilDeadline);
    return `${hours} hour${hours !== 1 ? 's' : ''} left`;
  }
  const days = Math.floor(hoursUntilDeadline / 24);
  return `${days} day${days !== 1 ? 's' : ''} left`;
};
const getStatusColor = (status: string) => {
  switch (status) {
    case 'urgent': return '#ff7a7a';
    case 'important': return '#ffe08a';
    case 'upcoming': return '#4de1c1';
    default: return '#b6aaff';
  }
};

const StudentDashboard = () => {
  const navigation = useNavigation();
  const [loading, setLoading] = useState(true);
  const [selectedTab, setSelectedTab] = useState('Today');
  const [schedule, setSchedule] = useState(defaultSchedule);
  const [assignments, setAssignments] = useState(defaultAssignments);
  const [plannerItems, setPlannerItems] = useState(defaultPlanner);

  useEffect(() => {
    // Simulate async fetch, replace with AsyncStorage if needed
    setTimeout(() => setLoading(false), 500);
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
        <Text style={styles.header}>Dashboard</Text>
        <Text style={styles.quote}>
          "Success is not final, failure is not fatal: it is the courage to continue that counts."
        </Text>
        {/* Schedule Section */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="time-outline" size={20} color="#00ffd0" />
              <Text style={styles.sectionTitle}>Schedule</Text>
            </View>
            <TouchableOpacity style={styles.sectionButton} /* onPress={() => navigation.navigate('Timetable')} */>
              {/* TODO: Add navigation logic for 'Timetable' screen */}
              <Text style={styles.sectionButtonText}>Full Schedule</Text>
              <Ionicons name="calendar" size={16} color="#00ffd0" />
            </TouchableOpacity>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabsScroll} contentContainerStyle={styles.tabsContainer}>
            {scheduleTabs.map((tab) => (
              <TouchableOpacity
                key={tab}
                style={[styles.tab, selectedTab === tab && styles.tabActive]}
                onPress={() => setSelectedTab(tab)}
              >
                <Text style={[styles.tabText, selectedTab === tab && styles.tabTextActive]}>{tab}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <Text style={styles.scheduleDate}>{selectedTab}</Text>
          <View style={styles.scheduleList}>
            {schedule.length === 0 ? (
              <View style={styles.emptyState}>
                <MaterialCommunityIcons name="coffee" size={48} color="#6b7280" style={{ opacity: 0.5 }} />
                <Text style={styles.emptyStateText}>No classes for this day. Enjoy your free time!</Text>
              </View>
            ) : (
              schedule.map((item, index) => (
                <TouchableOpacity
                  key={index}
                  style={styles.scheduleItem}
                  activeOpacity={0.85}
                >
                  <View style={styles.scheduleItemLeft}>
                    <Text style={styles.scheduleItemTitle}>{item.text}</Text>
                    <Text style={styles.scheduleItemTime}><Ionicons name="time-outline" size={14} color="#00ffd0" /> {item.time}  {item.location ? `• ${item.location}` : ''}</Text>
                  </View>
                  <Badge style={{ backgroundColor: 'transparent', borderColor: getStatusColor(item.status), borderWidth: 1 }} textStyle={{ color: getStatusColor(item.status) }}>{item.status === 'urgent' ? 'Soon' : item.status.charAt(0).toUpperCase() + item.status.slice(1)}</Badge>
                </TouchableOpacity>
              ))
            )}
          </View>
        </View>
        {/* Assignments Section */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <MaterialCommunityIcons name="book-open-variant" size={20} color="#0062ff" />
              <Text style={styles.sectionTitle}>Assignments</Text>
            </View>
            <TouchableOpacity style={[styles.sectionButton, { borderColor: '#0062ff' }]} /* onPress={() => navigation.navigate('Assignments')} */> 
              {/* TODO: Add navigation logic for 'Assignments' screen */}
              <Text style={[styles.sectionButtonText, { color: '#0062ff' }]}>All Assignments</Text>
              <MaterialCommunityIcons name="book-open-variant" size={16} color="#0062ff" />
            </TouchableOpacity>
          </View>
          <View style={styles.assignmentsList}>
            {assignments.length === 0 ? (
              <View style={styles.emptyState}>
                <MaterialCommunityIcons name="book-open-variant" size={48} color="#6b7280" style={{ opacity: 0.5 }} />
                <Text style={styles.emptyStateText}>No assignments due soon.</Text>
              </View>
            ) : (
              assignments.map((assignment) => {
                const deadlineStatus = getDeadlineStatus(assignment.deadline);
                const remainingTime = getRemainingTime(assignment.deadline);
                return (
                  <TouchableOpacity
                    key={assignment.id}
                    style={styles.assignmentCard}
                    activeOpacity={0.85}
                  >
                    <View style={styles.assignmentHeader}>
                      <Text style={styles.assignmentTitle}>{assignment.title}</Text>
                      <Badge style={{ backgroundColor: 'transparent', borderColor: getStatusColor(deadlineStatus), borderWidth: 1 }} textStyle={{ color: getStatusColor(deadlineStatus) }}>{remainingTime}</Badge>
                    </View>
                    <Text style={styles.assignmentSubject}>{assignment.subject}</Text>
                    {assignment.progress !== undefined && (
                      <View style={styles.assignmentProgressBarBg}>
                        <View style={[styles.assignmentProgressBar, { width: `${assignment.progress}%`, backgroundColor: getStatusColor(deadlineStatus) }]} />
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })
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
            <TouchableOpacity style={[styles.sectionButton, { borderColor: '#8b5cf6' }]} /* onPress={() => navigation.navigate('Planner')} */> 
              {/* TODO: Add navigation logic for 'Planner' screen */}
              <Text style={[styles.sectionButtonText, { color: '#8b5cf6' }]}>Full Planner</Text>
              <Ionicons name="calendar-outline" size={16} color="#8b5cf6" />
            </TouchableOpacity>
          </View>
          <View style={styles.plannerList}>
            {plannerItems.length === 0 ? (
              <View style={styles.emptyState}>
                <Ionicons name="calendar-outline" size={48} color="#6b7280" style={{ opacity: 0.5 }} />
                <Text style={styles.emptyStateText}>No upcoming planner items</Text>
              </View>
            ) : (
              plannerItems.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  style={styles.plannerItem}
                  activeOpacity={0.85}
                >
                  <View style={styles.plannerItemHeader}>
                    <Text style={styles.plannerItemTitle}>{item.title}</Text>
                    <Badge style={{ backgroundColor: 'transparent', borderColor: getStatusColor(item.type), borderWidth: 1 }} textStyle={{ color: getStatusColor(item.type) }}>{item.type}</Badge>
                  </View>
                  <Text style={styles.plannerItemDesc}>{item.description}</Text>
                  <Text style={styles.plannerItemTime}><Ionicons name="calendar" size={14} color="#8b5cf6" /> {item.date} <Ionicons name="time-outline" size={14} color="#8b5cf6" /> {item.time}</Text>
                </TouchableOpacity>
              ))
            )}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#121212' },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#121212' },
  loadingText: { color: '#00ffd0', marginTop: 10 },
  scrollView: { flex: 1 },
  contentContainer: { padding: 16, paddingBottom: 32 },
  header: { fontSize: 28, fontWeight: 'bold', color: '#fff', marginBottom: 8 },
  quote: { color: '#9ca3af', fontStyle: 'italic', marginBottom: 24 },
  sectionCard: {
    borderRadius: 16,
    backgroundColor: '#18181b',
    padding: 16,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#23232a',
    overflow: 'hidden',
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: '#fff', marginLeft: 4 },
  sectionButton: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#23232a', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: '#18181b' },
  sectionButtonText: { color: '#9ca3af', fontSize: 12, fontWeight: 'bold', marginRight: 4 },
  tabsScroll: { marginBottom: 12 },
  tabsContainer: { flexDirection: 'row', gap: 8 },
  tab: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8, backgroundColor: '#23232a', marginRight: 8 },
  tabActive: { backgroundColor: '#00ffd0' },
  tabText: { color: '#d1d5db', fontSize: 14 },
  tabTextActive: { color: '#000', fontWeight: 'bold' },
  scheduleDate: { color: '#9ca3af', fontSize: 13, marginBottom: 8 },
  scheduleList: { gap: 12 },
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
  scheduleItemLeft: { flex: 1 },
  scheduleItemTitle: { fontWeight: 'bold', color: '#fff', fontSize: 16, marginBottom: 2 },
  scheduleItemTime: { color: '#9ca3af', fontSize: 12, marginBottom: 2 },
  assignmentsList: { gap: 12 },
  assignmentCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    backgroundColor: '#18181b',
    borderColor: '#23232a',
  },
  assignmentHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  assignmentTitle: { fontWeight: 'bold', color: '#fff', fontSize: 16 },
  assignmentSubject: { color: '#9ca3af', fontSize: 12, marginBottom: 4 },
  assignmentProgressBarBg: { height: 6, backgroundColor: '#23232a', borderRadius: 3, marginBottom: 4, width: '100%' },
  assignmentProgressBar: { height: 6, borderRadius: 3 },
  plannerList: { gap: 12 },
  plannerItem: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    backgroundColor: '#18181b',
    borderColor: '#23232a',
  },
  plannerItemHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  plannerItemTitle: { fontWeight: 'bold', color: '#fff', fontSize: 16 },
  plannerItemDesc: { color: '#9ca3af', fontSize: 12, marginBottom: 4 },
  plannerItemTime: { color: '#8b5cf6', fontSize: 12 },
  emptyState: { alignItems: 'center', justifyContent: 'center', paddingVertical: 24 },
  emptyStateText: { color: '#6b7280', fontSize: 14, marginTop: 8, textAlign: 'center' },
});

export default StudentDashboard;