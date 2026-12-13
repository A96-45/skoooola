import React, { useCallback, useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useApi } from '../../context/ApiContext';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../services/supabaseClient';
import { useAppTheme } from '../../context/ThemeContext';
import GlobalSearchModal from '../../components/GlobalSearchModal';
import { FadeInView } from '../../components/ui/AnimatedMotion';
import LoadingIndicator from '../../components/ui/LoadingIndicator';
import type { HomeSummary, LessonStatus } from '../../services/apiClient';

// ── Helpers ──

const statusColor: Record<LessonStatus, string> = {
  online: '#60a5fa',
  physical: '#4ade80',
  no_class: '#f87171',
  not_confirmed: '#facc15',
};

const statusLabel: Record<LessonStatus, string> = {
  online: 'CONFIRMED · ONLINE',
  physical: 'CONFIRMED · PHYSICAL',
  no_class: 'CONFIRMED · NO CLASS',
  not_confirmed: 'NOT CONFIRMED',
};

const statusIcon: Record<LessonStatus, keyof typeof Ionicons.glyphMap> = {
  online: 'videocam',
  physical: 'location',
  no_class: 'close-circle',
  not_confirmed: 'help-circle',
};

function assignmentTimerColor(dueDate: string): string {
  const h = (new Date(dueDate).getTime() - Date.now()) / 3600000;
  if (h < 24) return '#f87171';
  if (h < 72) return '#fb923c';
  return '#4ade80';
}

function assessmentTimerColor(date: string | null): string {
  if (!date) return '#9ca3af';
  const d = (new Date(date).getTime() - Date.now()) / 86400000;
  if (d <= 3) return '#f87171';
  if (d <= 14) return '#fb923c';
  return '#4ade80';
}

function timeUntil(isoDate: string): string {
  const diff = new Date(isoDate).getTime() - Date.now();
  if (diff < 0) return 'Overdue';
  const h = Math.floor(diff / 3600000);
  if (h < 24) return `${h}h left`;
  const d = Math.floor(h / 24);
  return `${d}d left`;
}

function getResultTotal(results: HomeSummary['results']) {
  let earned = 0;
  let possible = 0;
  let included = 0;
  for (const result of results) {
    const grade = String(result.grade ?? '');
    const fraction = grade.match(/^\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*$/);
    const percentage = grade.match(/^\s*(\d+(?:\.\d+)?)\s*%\s*$/);
    const score = fraction
      ? { earned: Number(fraction[1]), possible: Number(fraction[2]) }
      : percentage
      ? { earned: Number(percentage[1]), possible: 100 }
      : null;
    if (!score || score.possible <= 0) continue;
    earned += score.earned;
    possible += score.possible;
    included += 1;
  }
  return { earned, possible, included, notIncluded: results.length - included };
}

// ── Component ──

export default function StudentDashboard() {
  const api = useApi();
  const { user } = useAuth();
  const router = useRouter();
  const { theme } = useAppTheme();
  const [data, setData] = useState<HomeSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  const [unreadAlertCount, setUnreadAlertCount] = useState(0);
  const [showAllAssignments, setShowAllAssignments] = useState(false);
  const [showAllAssessments, setShowAllAssessments] = useState(false);
  const [showAllResults, setShowAllResults] = useState(false);

  const refreshUnreadAlertCount = useCallback(async () => {
    try {
      const alerts = await api.fetchAlerts();
      setUnreadAlertCount(alerts.reduce((count, alert) => count + (alert.read ? 0 : 1), 0));
    } catch {
      // Keep the last displayed count when the service is temporarily unavailable.
    }
  }, [api]);

  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase
      .channel(`student-dashboard-notifications-${user.id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'user_notifications',
        filter: `recipient_user_id=eq.${user.id}`,
      }, () => {
        void refreshUnreadAlertCount();
        void api.fetchHomeSummary().then(setData).catch((error) => {
          console.warn('Could not refresh the student dashboard after a notification:', error);
        });
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [api, refreshUnreadAlertCount, user?.id]);

  const loadSummary = useCallback(async (isActive: () => boolean = () => true) => {
    void refreshUnreadAlertCount();
    setLoadError(null);
    try {
      const cached = await api.fetchCachedHomeSummary();
      if (cached && isActive()) {
        setData(cached);
      }
    } catch (error) {
      if (isActive()) {
        setLoadError(error instanceof Error ? error.message : 'Could not load saved Home data.');
      }
    }

    try {
      const latest = await api.fetchHomeSummary();
      if (isActive()) {
        setData(latest);
        setLoadError(null);
      }
    } catch (error) {
      if (isActive()) {
        const message = error instanceof Error ? error.message : 'Could not refresh Home data.';
        setLoadError(message);
      }
    }
  }, [api, refreshUnreadAlertCount]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadSummary(() => active);
      return () => {
        active = false;
      };
    }, [loadSummary])
  );

  if (!data) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        {loadError ? (
          <View style={{ alignItems: 'center', gap: 12, padding: 24 }}>
            <Text style={{ color: '#fca5a5', textAlign: 'center' }}>{loadError}</Text>
            <TouchableOpacity onPress={() => void loadSummary()}>
              <Text style={{ color: '#00ffd0', fontWeight: '700' }}>Try again</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <LoadingIndicator />
        )}
      </SafeAreaView>
    );
  }

  const openAssignments = data.assignments.filter((a) => !a.submitted);
  const completedCount = data.assignments.filter((a) => a.submitted).length;
  const urgentAssignment = openAssignments.find(
    (a) => (new Date(a.dueDate).getTime() - Date.now()) / 3600000 < 24
  );
  const upcomingAssessment = data.assessments.find((ex) => {
    if (!ex.date) return false;
    const days = (new Date(ex.date).getTime() - Date.now()) / 86400000;
    return days >= 0 && days <= 7;
  });
  const resultTotal = getResultTotal(data.results);
  const visibleAssignments = showAllAssignments ? openAssignments : openAssignments.slice(0, 3);
  const visibleAssessments = showAllAssessments ? data.assessments : data.assessments.slice(0, 3);
  const visibleResults = showAllResults ? data.results : data.results.slice(0, 3);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      {theme.isDark && (
        <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />
      )}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {loadError && (
          <Text style={{ color: '#fca5a5', marginBottom: 10 }}>
            Showing saved information. {loadError}
          </Text>
        )}
        {/* Header: greeting, date, search, planner, alerts */}
        <View style={styles.header}>
          <View style={styles.headerTop}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.greeting, { color: theme.text }]}>Home</Text>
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
                onPress={() => router.push('/student/planner' as any)}
                activeOpacity={0.7}
              >
                <Ionicons name="calendar-outline" size={20} color={theme.accent} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.alertsBadge, { backgroundColor: theme.surface, borderColor: theme.border }]}
                onPress={() => router.push('/student/alerts' as any)}
                activeOpacity={0.7}
              >
                <Ionicons name="notifications-outline" size={20} color={theme.text} />
                {unreadAlertCount > 0 && (
                  <View style={styles.alertsDot}>
                    <Text style={styles.alertsDotText}>{unreadAlertCount > 99 ? '99+' : unreadAlertCount}</Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>
          </View>
          {urgentAssignment && (
            <TouchableOpacity
              style={styles.reminderBanner}
              activeOpacity={0.8}
              onPress={() =>
                router.push(`/student/unit/${urgentAssignment.unitId}?tab=assignments` as any)
              }
            >
              <Ionicons name="alarm-outline" size={16} color="#fb923c" />
              <Text style={styles.reminderBannerText}>
                Reminder: {urgentAssignment.unitCode} "{urgentAssignment.title}" is due {timeUntil(urgentAssignment.dueDate)} — Tap to open
              </Text>
              <Ionicons name="chevron-forward" size={15} color="#fb923c" />
            </TouchableOpacity>
          )}

          {upcomingAssessment && upcomingAssessment.date && (
            <TouchableOpacity
              style={[styles.reminderBanner, { borderColor: '#818cf840', backgroundColor: '#818cf814' }]}
              activeOpacity={0.8}
              onPress={() =>
                router.push(`/student/unit/${upcomingAssessment.unitId}?tab=assessments` as any)
              }
            >
              <Ionicons name="school-outline" size={16} color="#818cf8" />
              <Text style={[styles.reminderBannerText, { color: '#c7d2fe' }]}>
                {upcomingAssessment.unitCode} {upcomingAssessment.type} in {timeUntil(upcomingAssessment.date)} ({upcomingAssessment.venue || 'Venue not set'})
              </Text>
              <Ionicons name="chevron-forward" size={15} color="#818cf8" />
            </TouchableOpacity>
          )}
        </View>

        {/* ── Capsule 1: Timetable (Dynamically read from enrolled units & alerts) ── */}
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
                {data.todayLessons.length} classes
              </Text>
            </View>
          </View>

          {data.todayLessons.length === 0 ? (
            <View style={styles.emptyInner}>
              <Ionicons name="sunny-outline" size={24} color="#9ca3af" />
              <Text style={styles.emptyText}>No classes scheduled for today</Text>
            </View>
          ) : (
            data.todayLessons.map((lesson, idx) => (
              <TouchableOpacity
                key={lesson.id}
                style={[
                  styles.capsuleItem,
                  idx < data.todayLessons.length - 1 && styles.capsuleItemDivider,
                ]}
                activeOpacity={0.75}
                onPress={() => router.push(`/student/unit/${lesson.unitId}` as any)}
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
                <Text style={styles.lessonUnit} numberOfLines={1}>
                  {lesson.unitCode} · {lesson.unitName}
                </Text>
                <View style={styles.lessonMeta}>
                  <Ionicons name="location-outline" size={13} color="#9ca3af" />
                  <Text style={styles.lessonMetaText}>{lesson.venue}</Text>
                  <View style={{ flex: 1 }} />
                  <Ionicons name="chevron-forward" size={14} color="#71717a" />
                </View>
              </TouchableOpacity>
            ))
          )}
        </View>

        {/* ── Capsule 2: Assignments ── */}
        <View style={styles.capsule}>
          <View style={styles.capsuleHeader}>
            <View style={styles.capsuleTitleRow}>
              <View style={[styles.capsuleIconWrap, { backgroundColor: '#60a5fa18' }]}>
                <MaterialCommunityIcons
                  name="file-document-edit-outline"
                  size={18}
                  color="#60a5fa"
                />
              </View>
              <Text style={styles.capsuleTitle}>Assignments</Text>
            </View>
            <View style={styles.capsuleCountPill}>
              <Text style={styles.capsuleCountText}>
                {openAssignments.length} open
              </Text>
            </View>
          </View>

          {openAssignments.length === 0 ? (
            <View style={styles.emptyInner}>
              <Ionicons name="checkmark-done-circle" size={24} color="#4ade80" />
              <Text style={styles.emptyText}>All caught up!</Text>
            </View>
          ) : (
            visibleAssignments.map((a, idx) => {
              const color = assignmentTimerColor(a.dueDate);
              return (
                <TouchableOpacity
                  key={a.id}
                  style={[
                    styles.assignmentRow,
                    idx < visibleAssignments.length - 1 && styles.capsuleItemDivider,
                  ]}
                  activeOpacity={0.75}
                  onPress={() =>
                    router.push(`/student/unit/${a.unitId}?tab=assignments` as any)
                  }
                >
                  <View style={[styles.timerDot, { backgroundColor: color }]} />
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={styles.assignmentTitle}>{a.title}</Text>
                    <View style={styles.assignmentMeta}>
                      <Text style={styles.assignmentUnit}>{a.unitCode}</Text>
                      <View
                        style={[
                          styles.typeBadge,
                          a.type === 'group' && styles.typeBadgeGroup,
                        ]}
                      >
                        <Text style={styles.typeBadgeText}>
                          {a.type === 'group' ? 'Group' : 'Individual'}
                        </Text>
                      </View>
                    </View>
                  </View>
                  <Text style={[styles.timerText, { color }]}>
                    {timeUntil(a.dueDate)}
                  </Text>
                </TouchableOpacity>
              );
            })
          )}

          {openAssignments.length > 3 && (
            <TouchableOpacity style={styles.showMoreButton} onPress={() => setShowAllAssignments((value) => !value)}>
              <Text style={styles.showMoreText}>{showAllAssignments ? 'Show fewer' : `See all ${openAssignments.length} assignments`}</Text>
              <Ionicons name={showAllAssignments ? 'chevron-up' : 'chevron-down'} size={15} color="#a1a1aa" />
            </TouchableOpacity>
          )}

          {completedCount > 0 && (
            <View style={styles.completedFooter}>
              <Ionicons name="checkmark-circle" size={15} color="#4ade80" />
              <Text style={styles.completedText}>
                {completedCount} submitted
              </Text>
            </View>
          )}
        </View>

        {/* ── Capsule 3: Deadlines & Assessments ── */}
        <View style={styles.capsule}>
          <View style={styles.capsuleHeader}>
            <View style={styles.capsuleTitleRow}>
              <View style={[styles.capsuleIconWrap, { backgroundColor: '#818cf818' }]}>
                <Ionicons name="school-outline" size={18} color="#818cf8" />
              </View>
              <Text style={styles.capsuleTitle}>Deadlines & Assessments</Text>
            </View>
            <View style={styles.capsuleCountPill}>
              <Text style={styles.capsuleCountText}>
                {data.assessments.length} total
              </Text>
            </View>
          </View>

          {visibleAssessments.map((a, idx) => {
            const color = assessmentTimerColor(a.date);
            return (
              <TouchableOpacity
                key={a.id}
                style={[
                  styles.assessmentRow,
                  idx < visibleAssessments.length - 1 && styles.capsuleItemDivider,
                ]}
                activeOpacity={0.75}
                onPress={() =>
                  router.push(`/student/unit/${a.unitId}?tab=assessments` as any)
                }
              >
                <View style={[styles.assessmentTypeBadge, { borderColor: color }]}>
                  <Text style={[styles.assessmentTypeText, { color }]}>
                    {a.type}
                  </Text>
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={styles.assessmentUnit}>{a.unitName}</Text>
                  <Text style={styles.assessmentCode}>{a.unitCode}</Text>
                </View>
                {a.date ? (
                  <View style={styles.assessmentRight}>
                    <Text style={[styles.assessmentTimer, { color }]}>
                      {timeUntil(a.date)}
                    </Text>
                    <Text style={styles.assessmentVenue}>{a.venue}</Text>
                  </View>
                ) : (
                  <Text style={styles.assessmentNotSet}>Date not set yet</Text>
                )}
              </TouchableOpacity>
            );
          })}
          {data.assessments.length > 3 && (
            <TouchableOpacity style={styles.showMoreButton} onPress={() => setShowAllAssessments((value) => !value)}>
              <Text style={styles.showMoreText}>{showAllAssessments ? 'Show fewer' : `See all ${data.assessments.length} assessments`}</Text>
              <Ionicons name={showAllAssessments ? 'chevron-up' : 'chevron-down'} size={15} color="#a1a1aa" />
            </TouchableOpacity>
          )}
        </View>

        {/* ── Capsule 4: Results & Performance ── */}
        <View style={styles.capsule}>
          <View style={styles.capsuleHeader}>
            <View style={styles.capsuleTitleRow}>
              <View style={[styles.capsuleIconWrap, { backgroundColor: '#4ade8018' }]}>
                <Ionicons name="ribbon-outline" size={18} color="#4ade80" />
              </View>
              <Text style={styles.capsuleTitle}>Results & Grades</Text>
            </View>
            <View style={styles.capsuleCountPill}>
              <Text style={styles.capsuleCountText}>
                {data.results.length} graded
              </Text>
            </View>
          </View>

          {data.results.length > 0 && (
            <View style={styles.resultTotalRow}>
              <View>
                <Text style={styles.resultTotalLabel}>Your total points</Text>
                {resultTotal.notIncluded > 0 && (
                  <Text style={styles.resultTotalNote}>
                    {resultTotal.notIncluded} result(s) need an earned/possible format to total
                  </Text>
                )}
              </View>
              <Text style={styles.resultTotalValue}>
                {resultTotal.included > 0
                  ? `${resultTotal.earned} / ${resultTotal.possible}`
                  : '—'}
              </Text>
            </View>
          )}

          {data.results.length === 0 ? (
            <View style={styles.emptyInner}>
              <Ionicons name="stats-chart-outline" size={22} color="#9ca3af" />
              <Text style={styles.emptyText}>No results have been released to you yet</Text>
            </View>
          ) : (
            visibleResults.map((result, idx, arr) => (
                <TouchableOpacity
                  key={`res-${result.id}`}
                  style={[
                    styles.assignmentRow,
                    idx < arr.length - 1 && styles.capsuleItemDivider,
                  ]}
                  activeOpacity={0.75}
                  onPress={() =>
                    router.push(`/student/unit/${result.unitId}?tab=assignments` as any)
                  }
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.assignmentTitle}>{result.title}</Text>
                    <Text style={styles.assignmentUnit}>
                      {result.unitCode} · {result.type === 'group' ? 'Group Work · shared result' : 'Individual'}
                    </Text>
                    {result.feedback && (
                      <Text style={[styles.assignmentUnit, { color: '#9ca3af', marginTop: 2 }]} numberOfLines={2}>
                        “{result.feedback}”
                      </Text>
                    )}
                  </View>
                  <View
                    style={{
                      backgroundColor: '#4ade8020',
                      borderWidth: 1,
                      borderColor: '#4ade8040',
                      borderRadius: 12,
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      marginLeft: 10,
                    }}
                  >
                    <Text style={{ color: '#4ade80', fontWeight: '700', fontSize: 13 }}>
                      {result.grade}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))
          )}
          {data.results.length > 3 && (
            <TouchableOpacity style={styles.showMoreButton} onPress={() => setShowAllResults((value) => !value)}>
              <Text style={styles.showMoreText}>{showAllResults ? 'Show fewer' : `See all ${data.results.length} results`}</Text>
              <Ionicons name={showAllResults ? 'chevron-up' : 'chevron-down'} size={15} color="#a1a1aa" />
            </TouchableOpacity>
          )}
        </View>
        </FadeInView>

        <View style={{ height: 84 }} />
      </ScrollView>

      <GlobalSearchModal
        visible={showSearch}
        role="student"
        onClose={() => setShowSearch(false)}
      />
    </SafeAreaView>
  );
}

// ── Styles ──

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
  greeting: { fontSize: 26, fontWeight: '700', color: '#ffffff', letterSpacing: -0.4 },
  date: { fontSize: 13, color: '#9ca3af', marginTop: 2 },
  reminderBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fb923c18',
    borderWidth: 1,
    borderColor: '#fb923c40',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginTop: 10,
  },
  reminderBannerText: { flex: 1, fontSize: 12, color: '#fed7aa', fontWeight: '500' },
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

  capsule: {
    backgroundColor: '#0a0b0b',
    borderRadius: 22,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#1d2020',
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
  showMoreButton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingTop: 11, marginTop: 3, borderTopWidth: 1, borderTopColor: '#1b1d1e',
  },
  showMoreText: { color: '#a1a1aa', fontSize: 12, fontWeight: '600' },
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
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 7,
    backgroundColor: '#00ffd010',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statusBannerText: { fontSize: 11, color: '#00ffd0', flex: 1 },

  assignmentRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11 },
  timerDot: { width: 10, height: 10, borderRadius: 5 },
  assignmentTitle: { fontSize: 14, fontWeight: '600', color: '#ffffff', marginBottom: 4 },
  assignmentMeta: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  assignmentUnit: { fontSize: 12, color: '#9ca3af' },
  typeBadge: {
    backgroundColor: '#1e3a5f',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  typeBadgeGroup: { backgroundColor: '#3b1f5e' },
  typeBadgeText: { fontSize: 10, color: '#d1d5db', fontWeight: '600' },
  timerText: { fontSize: 13, fontWeight: '700', marginLeft: 8 },
  completedFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#1f1f26',
  },
  completedText: { fontSize: 12, color: '#4ade80', fontWeight: '500' },
  resultTotalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 14,
    backgroundColor: '#4ade8010',
    padding: 12,
    marginBottom: 8,
  },
  resultTotalLabel: { color: '#d1d5db', fontSize: 13, fontWeight: '600' },
  resultTotalNote: { color: '#9ca3af', fontSize: 10, marginTop: 3 },
  resultTotalValue: { color: '#4ade80', fontSize: 16, fontWeight: '800' },

  assessmentRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11 },
  assessmentTypeBadge: {
    borderWidth: 1.5,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 4,
    minWidth: 52,
    alignItems: 'center',
  },
  assessmentTypeText: { fontSize: 11, fontWeight: '700' },
  assessmentUnit: { fontSize: 14, fontWeight: '600', color: '#ffffff' },
  assessmentCode: { fontSize: 12, color: '#9ca3af', marginTop: 2 },
  assessmentRight: { alignItems: 'flex-end' },
  assessmentTimer: { fontSize: 13, fontWeight: '700' },
  assessmentVenue: { fontSize: 11, color: '#9ca3af', marginTop: 2 },
  assessmentNotSet: { fontSize: 12, color: '#9ca3af', fontStyle: 'italic' },
});
