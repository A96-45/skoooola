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
import type { AlertItem } from '../../services/apiClient';
import LoadingIndicator from '../../components/ui/LoadingIndicator';

export default function LecturerAlertsScreen() {
  const api = useApi();
  const router = useRouter();
  const [alerts, setAlerts] = useState<AlertItem[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      api.fetchLecturerAlerts().then(setAlerts);
    }, [api])
  );

  const handlePress = (a: AlertItem) => {
    if (a.type === 'system') {
      // Unit invitation → go to Courses to accept/decline
      router.push('/lecturer/units' as any);
    } else if (a.unitId) {
      router.push(`/lecturer/units/${a.unitId}` as any);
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
                style={styles.alertCard}
                onPress={() => handlePress(a)}
                activeOpacity={0.78}
              >
                <View style={styles.iconWrap}>
                  <Ionicons
                    name={a.type === 'system' ? 'mail-unread-outline' : 'notifications-outline'}
                    size={20}
                    color="#00ffd0"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>{a.title}</Text>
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
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#18181b',
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: { fontSize: 14, fontWeight: '600', color: '#ffffff' },
  body: { fontSize: 12, color: '#d1d5db', marginTop: 3, lineHeight: 17 },
  time: { fontSize: 10, color: '#71717a', marginTop: 4 },
});
