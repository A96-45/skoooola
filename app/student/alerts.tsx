import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useApi } from '../../context/ApiContext';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../services/supabaseClient';
import { realtime } from '../../services/realtimeMock';
import LoadingIndicator from '../../components/ui/LoadingIndicator';
import type { AlertItem } from '../../services/apiClient';

const alertIcon: Partial<Record<AlertItem['type'], keyof typeof Ionicons.glyphMap>> = {
  lesson_change: 'calendar-outline',
  announcement: 'megaphone-outline',
  assignment: 'document-text-outline',
  group: 'people-outline',
  assessment: 'school-outline',
  resource: 'folder-open-outline',
  system: 'notifications-outline',
  invite: 'mail-unread-outline',
  submission: 'document-text-outline',
  grade: 'school-outline',
};

export default function AlertsScreen() {
  const api = useApi();
  const router = useRouter();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const [alerts, setAlerts] = useState<AlertItem[] | null>(null);
  const [markingAllRead, setMarkingAllRead] = useState(false);

  const refreshAlerts = useCallback(async () => {
    const latest = await api.fetchAlerts();
    setAlerts(latest);
  }, [api]);

  useFocusEffect(
    useCallback(() => {
      void refreshAlerts().catch(() => undefined);
    }, [refreshAlerts]),
  );

  const unreadCount = useMemo(
    () => alerts?.reduce((count, alert) => count + (alert.read ? 0 : 1), 0) || 0,
    [alerts],
  );

  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase
      .channel(`student-notifications-${user.id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'user_notifications',
        filter: `recipient_user_id=eq.${user.id}`,
      }, () => { void refreshAlerts().catch(() => undefined); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [refreshAlerts, user?.id]);

  useEffect(() => {
    const handler = (newAlert: AlertItem) => {
      setAlerts((prev) => {
        const byId = new Map((prev || []).map((item) => [item.id, item]));
        byId.set(newAlert.id, newAlert);
        return [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      });
    };
    realtime.on('alert', handler);
    return () => {
      realtime.off('alert', handler);
    };
  }, []);

  const handlePressAlert = async (alert: AlertItem) => {
    await api.markAlertRead(alert.id);
    setAlerts((prev) =>
      prev ? prev.map((a) => (a.id === alert.id ? { ...a, read: true } : a)) : prev
    );
    if (alert.unitId) {
      router.push(`/student/unit/${alert.unitId}` as any);
    }
  };

  const handleMarkAllRead = async () => {
    if (markingAllRead || unreadCount === 0) return;
    setMarkingAllRead(true);
    try {
      await api.markAllAlertsRead();
      setAlerts((previous) => previous?.map((alert) => ({ ...alert, read: true })) || []);
    } catch (error) {
      console.warn('Could not mark all alerts as read:', error);
    } finally {
      setMarkingAllRead(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />

      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color="#ffffff" />
        </TouchableOpacity>
        <View style={styles.headerTextWrap}>
          <Text style={styles.headerTitle}>Alerts</Text>
          <Text style={styles.headerSubtitle}>
            {unreadCount === 0 ? 'You’re all caught up' : `${unreadCount} unread`}
          </Text>
        </View>
        {unreadCount > 0 && (
          <TouchableOpacity
            onPress={() => void handleMarkAllRead()}
            disabled={markingAllRead}
            style={styles.markAllButton}
            accessibilityRole="button"
          >
            <Text style={styles.markAllText}>{markingAllRead ? 'Saving…' : 'Mark all read'}</Text>
          </TouchableOpacity>
        )}
      </View>

      {!alerts ? (
        <View style={styles.loadingContainer}>
          <LoadingIndicator />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(112, insets.bottom + 96) }]}
          showsVerticalScrollIndicator={false}
        >
          {alerts.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="notifications-off-outline" size={32} color="#9ca3af" />
              <Text style={styles.emptyText}>No alerts yet</Text>
            </View>
          ) : (
            alerts.map((a) => (
              <TouchableOpacity
                key={a.id}
                style={[styles.alertCard, !a.read && styles.alertCardUnread]}
                onPress={() => handlePressAlert(a)}
                activeOpacity={0.8}
              >
                <View style={styles.iconWrap}>
                  <Ionicons
                    name={alertIcon[a.type] || 'notifications-outline'}
                    size={20}
                    color={a.read ? '#9ca3af' : '#00ffd0'}
                  />
                </View>
                <View style={styles.alertContent}>
                  <View style={styles.titleRow}>
                    <Text style={styles.title} numberOfLines={2}>{a.title}</Text>
                    {!a.read && (
                      <View style={styles.unreadBadge}>
                        <Text style={styles.unreadText}>NEW</Text>
                      </View>
                    )}
                  </View>
                  {a.body.trim() && !a.title.toLowerCase().endsWith(a.body.trim().toLowerCase()) && (
                    <Text style={styles.body} numberOfLines={3}>{a.body}</Text>
                  )}
                  <Text style={styles.time}>
                    {new Date(a.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                  </Text>
                </View>
              </TouchableOpacity>
            ))
          )}
          <View style={{ height: 80 }} />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  headerTextWrap: { flex: 1, minWidth: 0 },
  backBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: '#18181b',
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#ffffff',
  },
  headerSubtitle: { color: '#9ca3af', fontSize: 12, marginTop: 1 },
  markAllButton: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#00ffd018',
  },
  markAllText: { color: '#00ffd0', fontSize: 11, fontWeight: '700' },
  scrollContent: {
    padding: 16,
  },
  emptyCard: {
    backgroundColor: '#18181b',
    borderRadius: 12,
    padding: 24,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  emptyText: {
    color: '#9ca3af',
    fontSize: 14,
  },
  alertCard: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#18181b',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#23232a',
    gap: 12,
  },
  alertCardUnread: {
    borderColor: '#00ffd040',
  },
  alertContent: { flex: 1, minWidth: 0 },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#23232a',
    justifyContent: 'center',
    alignItems: 'center',
  },
  titleRow: {
    width: '100%',
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  title: {
    fontSize: 15,
    fontWeight: '600',
    color: '#ffffff',
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
  },
  unreadBadge: {
    backgroundColor: '#00ffd020',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginLeft: 8,
  },
  unreadText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#00ffd0',
  },
  body: {
    fontSize: 13,
    color: '#d1d5db',
    lineHeight: 18,
    flexShrink: 1,
  },
  time: {
    fontSize: 11,
    color: '#9ca3af',
    marginTop: 6,
  },
});
