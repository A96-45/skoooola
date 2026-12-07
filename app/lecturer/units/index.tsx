import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useApi } from '../../../context/ApiContext';
import TopRightAlertsButton from '../../../components/ui/TopRightAlertsButton';
import LoadingIndicator from '../../../components/ui/LoadingIndicator';
import type { LecturerInvite, LecturerUnitSummary } from '../../../services/apiClient';

export default function LecturerUnitsScreen() {
  const api = useApi();
  const router = useRouter();
  const { inviteId } = useLocalSearchParams<{ inviteId?: string }>();
  const promptedInvite = useRef<string | null>(null);
  const [units, setUnits] = useState<LecturerUnitSummary[] | null>(null);
  const [invites, setInvites] = useState<LecturerInvite[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async (isActive: () => boolean = () => true) => {
    setLoadError(null);
    try {
      const cached = await api.fetchCachedLecturerUnits();
      if (cached && isActive()) setUnits(cached);
    } catch (error) {
      if (isActive()) {
        setLoadError(error instanceof Error ? error.message : 'Could not load saved courses.');
      }
    }

    try {
      const [uList, iList] = await Promise.all([
        api.fetchLecturerUnits(),
        api.fetchLecturerInvites(),
      ]);
      if (isActive()) {
        setUnits(uList);
        setInvites(iList);
        setLoadError(null);
      }
    } catch (error) {
      if (isActive()) {
        setLoadError(error instanceof Error ? error.message : 'Could not load your courses.');
      }
    }
  }, [api]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void load(() => active);
      return () => {
        active = false;
      };
    }, [load])
  );

  const handleReviewInvite = (inv: LecturerInvite) => {
    const respond = async (accept: boolean) => {
      try {
        await api.respondToLecturerInvite(inv.id, accept);
        await load();
      } catch (error) {
        Alert.alert('Invitation Update Failed', error instanceof Error ? error.message : 'Please try again when connected.');
      }
    };
    Alert.alert(
      `${inv.unitCode} · ${inv.unitTitle}`,
      `Class: ${inv.className}\nUniversity: ${inv.university}\nInvited by: ${inv.invitedBy}\n\nAccepting adds this unit to Your courses and Home timetable.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Decline',
          style: 'destructive',
          onPress: () => void respond(false),
        },
        {
          text: 'Accept Unit',
          onPress: () => void respond(true),
        },
      ]
    );
  };

  useEffect(() => {
    if (!inviteId || promptedInvite.current === inviteId) return;
    const invitation = invites.find((item) => item.id === inviteId);
    if (!invitation) return;
    promptedInvite.current = inviteId;
    handleReviewInvite(invitation);
  }, [invites, inviteId]);

  return (
    <SafeAreaView style={styles.container}>
      <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.header, { flexDirection: 'row', alignItems: 'center' }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Your courses</Text>
            <Text style={styles.headerSub}>
              Lecturer · One account across universities
            </Text>
          </View>
          <TopRightAlertsButton role="lecturer" />
        </View>
        {units && loadError && (
          <TouchableOpacity
            onPress={() => void load()}
            style={{ paddingHorizontal: 20, paddingBottom: 10 }}
          >
            <Text style={{ color: '#fca5a5' }}>
              Showing saved courses. Refresh failed: {loadError} Tap to retry.
            </Text>
          </TouchableOpacity>
        )}

        {!units ? (
          loadError ? (
            <View style={[styles.courseCard, { alignItems: 'center', gap: 12, marginTop: 40 }]}>
              <Text style={styles.emptySub}>{loadError}</Text>
              <TouchableOpacity onPress={() => void load()}>
                <Text style={{ color: '#00ffd0', fontWeight: '700' }}>Try again</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <LoadingIndicator style={{ marginTop: 40 }} />
          )
        ) : units.length === 0 && invites.length === 0 ? (
          <View style={styles.courseCard}>
            <Text style={styles.emptyTitle}>No units yet</Text>
            <Text style={styles.emptySub}>
              When a Class Rep invites you to a unit, it will appear here for review.
            </Text>
          </View>
        ) : (
          <>
            {/* Accepted Units */}
            {units.map((u) => (
              <TouchableOpacity
                key={u.id}
                style={styles.courseCard}
                activeOpacity={0.78}
                onPress={() => router.push(`/lecturer/units/${u.id}` as any)}
              >
                <View style={styles.cardTop}>
                  <Text style={styles.cardTitle}>
                    {u.code} · {u.title}
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color="#9ca3af" />
                </View>
                <Text style={styles.cardMeta}>
                  Accepted · {u.className}
                </Text>
                <Text style={styles.cardUni}>{u.university}</Text>
              </TouchableOpacity>
            ))}

            {/* Pending Unit Invitations */}
            {invites.map((inv) => (
              <TouchableOpacity
                key={inv.id}
                style={[styles.courseCard, styles.inviteCard]}
                activeOpacity={0.78}
                onPress={() => handleReviewInvite(inv)}
              >
                <View style={styles.cardTop}>
                  <Text style={styles.cardTitle}>
                    {inv.unitCode} · Invitation
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color="#fb923c" />
                </View>
                <Text style={styles.cardMeta}>
                  {inv.unitTitle} · {inv.university}
                </Text>
                <Text style={styles.inviteHint}>Review before accepting</Text>
              </TouchableOpacity>
            ))}
          </>
        )}

        <View style={{ height: 88 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  scrollContent: { padding: 16 },
  header: { marginBottom: 18 },
  headerTitle: { fontSize: 24, fontWeight: '700', color: '#ffffff' },
  headerSub: { fontSize: 12, color: '#9ca3af', marginTop: 3 },
  courseCard: {
    backgroundColor: '#0c0c0c',
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  inviteCard: {
    borderColor: '#fb923c40',
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#ffffff', flex: 1 },
  cardMeta: { fontSize: 12, color: '#9ca3af' },
  cardUni: { fontSize: 12, color: '#818cf8', marginTop: 2 },
  inviteHint: { fontSize: 12, color: '#fb923c', marginTop: 4, fontWeight: '600' },
  emptyTitle: { fontSize: 16, fontWeight: '600', color: '#ffffff', marginBottom: 4 },
  emptySub: { fontSize: 13, color: '#9ca3af', lineHeight: 18 },
});
