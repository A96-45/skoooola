import React, { useCallback, useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useApi } from '../../context/ApiContext';
import { useAuth } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import GlobalSearchModal from '../../components/GlobalSearchModal';
import UniversityUnitSubmissionCard from '../../components/lecturer/UniversityUnitSubmissionCard';
import { FadeInView } from '../../components/ui/AnimatedMotion';
import LoadingIndicator from '../../components/ui/LoadingIndicator';
import { realtime } from '../../services/realtimeMock';
import type { AlertItem, LecturerHomeSummary, LessonStatus } from '../../services/apiClient';

const statusColor: Record<LessonStatus, string> = {
  online: '#60a5fa',
  physical: '#4ade80',
  no_class: '#f87171',
  not_confirmed: '#facc15',
};

const statusLabel: Record<LessonStatus, string> = {
  online: 'ONLINE',
  physical: 'PHYSICAL',
  no_class: 'NO CLASS',
  not_confirmed: 'NOT CONFIRMED',
};

const statusIcon: Record<LessonStatus, keyof typeof Ionicons.glyphMap> = {
  online: 'videocam',
  physical: 'location',
  no_class: 'close-circle',
  not_confirmed: 'help-circle',
};

export default function LecturerDashboard() {
  const api = useApi();
  const router = useRouter();
  const { user } = useAuth();
  const { theme } = useAppTheme();
  const { width: screenWidth } = useWindowDimensions();
  const [data, setData] = useState<LecturerHomeSummary | null>(null);
  const [showSearch, setShowSearch] = useState(false);

  useFocusEffect(
    useCallback(() => {
      api.fetchLecturerHomeSummary().then(setData);
    }, [api])
  );

  useEffect(() => {
    const refreshSubmissions = (alert: AlertItem) => {
      if (alert.type !== 'assignment' && alert.type !== 'group') return;
      api.fetchLecturerHomeSummary().then(setData).catch((error) => {
        console.error('Could not refresh lecturer submissions:', error);
      });
    };
    realtime.on('alert', refreshSubmissions);
    return () => realtime.off('alert', refreshSubmissions);
  }, [api]);

  if (!data) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <LoadingIndicator />
      </SafeAreaView>
    );
  }

  const firstUnconfirmed = data.unconfirmedLessons[0];
  const universityCardWidth = Math.min(Math.max(screenWidth * 0.84, 280), 390);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      {theme.isDark && (
        <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />
      )}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Header ── */}
        <View style={styles.header}>
          <View style={styles.headerTop}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.greeting, { color: theme.text }]}>
                {data.greeting}, {user?.name || 'Lecturer'}
              </Text>
              <Text style={[styles.date, { color: theme.subtext }]}>{data.date}</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TouchableOpacity
                style={[styles.alertsBadge, { backgroundColor: theme.surface, borderColor: theme.border }]}
                onPress={() => setShowSearch(true)}
                activeOpacity={0.7}
              >
                <Ionicons name="search-outline" size={20} color={theme.text} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.alertsBadge, { backgroundColor: theme.surface, borderColor: theme.border }]}
                onPress={() => router.push('/lecturer/planner' as any)}
                activeOpacity={0.7}
              >
                <Ionicons name="calendar-outline" size={20} color={theme.accent} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.alertsBadge, { backgroundColor: theme.surface, borderColor: theme.border }]}
                onPress={() => router.push('/lecturer/alerts' as any)}
                activeOpacity={0.7}
              >
                <Ionicons name="notifications-outline" size={20} color={theme.text} />
                {data.alertsCount > 0 && (
                  <View style={styles.alertsDot}>
                    <Text style={styles.alertsDotText}>{data.alertsCount}</Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>
          </View>

          {data.pendingInvitesCount > 0 && (
            <TouchableOpacity
              style={styles.inviteBanner}
              onPress={() => router.push('/lecturer/units' as any)}
            >
              <Ionicons name="mail-unread-outline" size={16} color="#000" />
              <Text style={styles.inviteBannerText}>
                {data.pendingInvitesCount} pending unit invitation(s) — Tap to review
              </Text>
              <Ionicons name="chevron-forward" size={16} color="#000" />
            </TouchableOpacity>
          )}

          {firstUnconfirmed && (
            <TouchableOpacity
              style={styles.confirmReminderBanner}
              onPress={() =>
                router.push(
                  `/lecturer/confirm-class?unitId=${firstUnconfirmed.unitId}&lessonId=${firstUnconfirmed.id}` as any
                )
              }
            >
              <Ionicons name="alert-circle-outline" size={16} color="#facc15" />
              <Text style={styles.confirmReminderText}>
                Reminder: Confirm {firstUnconfirmed.unitCode} ({firstUnconfirmed.day} {firstUnconfirmed.time})
              </Text>
              <Ionicons name="chevron-forward" size={15} color="#facc15" />
            </TouchableOpacity>
          )}
        </View>

        {/* ── Capsule 1: Timetable (Aligned with Accepted Units) ── */}
        <FadeInView delay={60}>
        <View style={styles.capsule}>
          <View style={styles.capsuleHeader}>
            <View style={styles.capsuleTitleRow}>
              <View style={[styles.capsuleIconWrap, { backgroundColor: '#00ffd018' }]}>
                <Ionicons name="calendar-outline" size={18} color="#00ffd0" />
              </View>
              <Text style={styles.capsuleTitle}>Timetable</Text>
            </View>
            <View style={styles.capsuleCountPill}>
              <Text style={styles.capsuleCountText}>
                {data.todayLessons.length} lessons
              </Text>
            </View>
          </View>

          {data.todayLessons.length === 0 ? (
            <View style={styles.emptyInner}>
              <Ionicons name="sunny-outline" size={24} color="#9ca3af" />
              <Text style={styles.emptyText}>No lessons scheduled for today</Text>
            </View>
          ) : (
            data.todayLessons.map((lesson, idx) => {
              const needsConfirm = lesson.status === 'not_confirmed';
              return (
                <View
                  key={lesson.id}
                  style={[
                    styles.capsuleItem,
                    idx < data.todayLessons.length - 1 && styles.capsuleItemDivider,
                  ]}
                >
                  <View style={styles.lessonTop}>
                    <View
                      style={[
                        styles.statusTag,
                        { backgroundColor: statusColor[lesson.status] + '20' },
                      ]}
                    >
                      <Ionicons
                        name={statusIcon[lesson.status]}
                        size={12}
                        color={statusColor[lesson.status]}
                      />
                      <Text
                        style={[
                          styles.statusText,
                          { color: statusColor[lesson.status] },
                        ]}
                      >
                        {statusLabel[lesson.status]}
                      </Text>
                    </View>
                    <Text style={styles.lessonTime}>{lesson.time}</Text>
                  </View>

                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.lessonUnit} numberOfLines={1}>
                        {lesson.unitCode} · {lesson.unitName}
                      </Text>
                      <View style={styles.lessonMeta}>
                        <Ionicons name="location-outline" size={13} color="#9ca3af" />
                        <Text style={styles.lessonMetaText}>{lesson.venue}</Text>
                      </View>
                    </View>

                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() =>
                        router.push(
                          `/lecturer/confirm-class?unitId=${lesson.unitId}&lessonId=${lesson.id}` as any
                        )
                      }
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 5,
                        paddingHorizontal: 13,
                        paddingVertical: 8,
                        borderRadius: 12,
                        backgroundColor: needsConfirm ? '#facc15' : '#00ffd0',
                      }}
                    >
                      <Ionicons
                        name="checkmark-circle"
                        size={15}
                        color="#000000"
                      />
                      <Text style={{ color: '#000000', fontSize: 12, fontWeight: '700' }}>
                        Confirm
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          )}
        </View>

        {/* ── Section 2: Submissions grouped by university ── */}
        <View style={styles.subHeaderRow}>
          <View style={styles.capsuleTitleRow}>
            <View style={[styles.capsuleIconWrap, { backgroundColor: '#fb923c18' }]}>
              <MaterialCommunityIcons
                name="clipboard-check-outline"
                size={18}
                color="#fb923c"
              />
            </View>
            <Text style={styles.capsuleTitle}>Submissions by University</Text>
          </View>
        </View>

        {data.universityUnitSubmissionCards.length === 0 ? (
          <View style={styles.capsule}>
            <Text style={styles.emptyText}>No unit assignments or submissions yet.</Text>
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.universityCarousel}
            style={{ marginBottom: 16 }}
          >
            {data.universityUnitSubmissionCards.map((unitCard) => (
              <UniversityUnitSubmissionCard
                key={unitCard.id}
                unitCard={unitCard}
                width={universityCardWidth}
                onPress={() =>
                  router.push(`/lecturer/units/${unitCard.unitId}?tab=assignments` as any)
                }
              />
            ))}
          </ScrollView>
        )}
        </FadeInView>

        <View style={{ height: 84 }} />
      </ScrollView>

      <GlobalSearchModal
        visible={showSearch}
        role="lecturer"
        onClose={() => setShowSearch(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  loadingContainer: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollContent: { padding: 16 },
  header: { marginBottom: 20 },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  greeting: { fontSize: 22, fontWeight: '700', color: '#ffffff' },
  date: { fontSize: 13, color: '#9ca3af', marginTop: 2 },
  alertsBadge: {
    position: 'relative',
    padding: 8,
    backgroundColor: '#18181b',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  alertsDot: {
    position: 'absolute',
    top: 2,
    right: 2,
    backgroundColor: '#f87171',
    borderRadius: 10,
    minWidth: 17,
    height: 17,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  alertsDotText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  inviteBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#00ffd0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 12,
  },
  inviteBannerText: { flex: 1, fontSize: 12, fontWeight: '700', color: '#000' },
  confirmReminderBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#facc1518',
    borderWidth: 1,
    borderColor: '#facc1540',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginTop: 10,
  },
  confirmReminderText: { flex: 1, fontSize: 12, color: '#fef08a', fontWeight: '500' },

  capsule: {
    backgroundColor: '#0c0c0c',
    borderRadius: 20,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  capsuleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  capsuleTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  capsuleIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  capsuleTitle: { fontSize: 16, fontWeight: '700', color: '#f3f4f6' },
  capsuleCountPill: {
    backgroundColor: '#18181b',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  capsuleCountText: { fontSize: 11, fontWeight: '600', color: '#9ca3af' },
  capsuleItem: { paddingVertical: 10 },
  capsuleItemDivider: { borderBottomWidth: 1, borderBottomColor: '#1f1f26' },
  emptyInner: { paddingVertical: 18, alignItems: 'center', gap: 6 },
  emptyText: { color: '#9ca3af', fontSize: 13 },

  lessonTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  statusTag: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    gap: 4,
  },
  statusText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  lessonTime: { fontSize: 12, color: '#d1d5db', fontWeight: '500' },
  lessonUnit: { fontSize: 15, fontWeight: '600', color: '#ffffff', marginBottom: 4 },
  lessonMeta: { flexDirection: 'row', alignItems: 'center' },
  lessonMetaText: { fontSize: 12, color: '#9ca3af', marginLeft: 4 },
  confirmActionText: { fontSize: 12, fontWeight: '700', color: '#00ffd0' },

  subHeaderRow: { marginBottom: 10 },
  universityCarousel: { gap: 12, paddingRight: 16 },
});
