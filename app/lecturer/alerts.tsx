import React, { useCallback, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useApi } from '../../context/ApiContext';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../services/supabaseClient';
import type { AlertItem } from '../../services/apiClient';
import LoadingIndicator from '../../components/ui/LoadingIndicator';

export default function LecturerAlertsScreen() {
  const api = useApi();
  const router = useRouter();
  const { user } = useAuth();
  const [alerts, setAlerts] = useState<AlertItem[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void (async () => {
        try {
          const cached = await api.fetchCachedLecturerAlerts();
          if (cached && active) setAlerts(cached);
        } catch {
          // ignore
        }
        try {
          const latest = await api.fetchLecturerAlerts();
          if (active) setAlerts(latest);
        } catch {
          if (active) setAlerts((prev) => prev ?? []);
        }
      })();
      return () => {
        active = false;
      };
    }, [api])
  );

  React.useEffect(() => {
    if (!user?.id) return;
    const channel = supabase
      .channel(`lecturer-notifications-${user.id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'user_notifications',
        filter: `recipient_user_id=eq.${user.id}`,
      }, () => {
        void api.fetchLecturerAlerts().then(setAlerts);
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [api, user?.id]);

  const handlePress = async (a: AlertItem) => {
    await api.markAlertRead(a.id);
    setAlerts((current) => current?.map((item) => item.id === a.id ? { ...item, read: true } : item) || null);
    if (a.type === 'invite') {
      router.push({ pathname: '/lecturer/units', params: { inviteId: a.id.replace(/^invite:/, '') } } as any);
    } else if (a.unitId) {
      router.push(`/lecturer/units/${a.unitId}` as any);
    } else if (a.type === 'system') {
      router.push('/lecturer/units' as any);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />

      <View style={styles.header}>
        <Text style={styles.headerTitle}>Alerts</Text>
        <Text style={styles.headerSub}>Invitations, lesson updates & submissions</Text>
      </View>

      {!alerts ? (
        <View style={styles.loadingContainer}>
          <LoadingIndicator />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {alerts.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="notifications-off-outline" size={30} color="#9ca3af" />
              <Text style={styles.emptyText}>No alerts yet</Text>
            </View>
          ) : (
            alerts.map((a) => (
              <TouchableOpacity
                key={a.id}
                style={[styles.alertCard, !a.read && styles.alertCardUnread]}
                onPress={() => handlePress(a)}
                activeOpacity={0.78}
              >
                <View style={styles.iconWrap}>
                  <Ionicons
                    name={a.type === 'system' || a.type === 'invite' ? 'mail-unread-outline' : a.type === 'submission' ? 'document-text-outline' : 'notifications-outline'}
                    size={20}
                    color={a.read ? '#9ca3af' : '#00ffd0'}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={styles.titleRow}>
                    <Text style={styles.title}>{a.title}</Text>
                    {!a.read && <Text style={styles.newBadge}>NEW</Text>}
                  </View>
                  <Text style={styles.body}>{a.body}</Text>
                  <Text style={styles.time}>{new Date(a.createdAt).toLocaleString()}</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color="#71717a" />
              </TouchableOpacity>
            ))
          )}
          <View style={{ height: 84 }} />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  headerTitle: { fontSize: 24, fontWeight: '700', color: '#ffffff' },
  headerSub: { fontSize: 12, color: '#9ca3af', marginTop: 2 },
  scrollContent: { padding: 16 },
  emptyCard: {
    backgroundColor: '#0c0c0c',
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  emptyText: { color: '#9ca3af', fontSize: 13 },
  alertCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0c0c0c',
    borderRadius: 18,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#23232a',
    gap: 12,
  },
  alertCardUnread: { borderColor: '#00ffd040' },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#18181b',
    justifyContent: 'center',
    alignItems: 'center',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 14, fontWeight: '600', color: '#ffffff' },
  newBadge: { color: '#00ffd0', fontSize: 9, fontWeight: '800', backgroundColor: '#00ffd020', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4 },
  body: { fontSize: 12, color: '#d1d5db', marginTop: 3, lineHeight: 17 },
  time: { fontSize: 10, color: '#71717a', marginTop: 4 },
});
