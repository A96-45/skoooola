import React, { useCallback, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useRouter } from 'expo-router';
import { useApi } from '../../context/ApiContext';
import { useActiveClass } from '../../context/ActiveClassContext';
import ManageClassModal from '../../components/student/ManageClassModal';
import TopRightAlertsButton from '../../components/ui/TopRightAlertsButton';
import { FadeInView } from '../../components/ui/AnimatedMotion';
import LoadingIndicator from '../../components/ui/LoadingIndicator';
import type { ClassDetail } from '../../services/apiClient';

export default function StudentUnitsScreen() {
  const api = useApi();
  const router = useRouter();
  const { activeClassId, setActiveClassId } = useActiveClass();
  const [classes, setClasses] = useState<ClassDetail[] | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);

  // Modals
  const [showManageModal, setShowManageModal] = useState(false);

  const loadClasses = useCallback(async () => {
    const list = await api.fetchMyClassDetails();
    setClasses(list);
    if (list.length > 0 && (!activeClassId || !list.some((c) => c.id === activeClassId))) {
      setActiveClassId(list[0].id);
    }
  }, [activeClassId, api, setActiveClassId]);

  useFocusEffect(
    useCallback(() => {
      loadClasses();
    }, [loadClasses])
  );

  const activeClass =
    classes?.find((c) => c.id === activeClassId) || classes?.[0] || null;

  const handlePaste = async () => {
    const text = await Clipboard.getStringAsync();
    if (text) {
      setJoinCode(text.trim().toUpperCase());
    }
  };

  const handleJoin = async () => {
    if (!joinCode.trim()) return;
    setJoining(true);
    try {
      const res = await api.joinClassByCode(joinCode);
      if (!res.success || !res.classDetail) {
        Alert.alert('Could Not Join', res.error || 'Invalid class code.');
        return;
      }
      setJoinCode('');
      await loadClasses();
      setActiveClassId(res.classDetail.id);
      Alert.alert(
        'Joined Class',
        `You are now enrolled in ${res.classDetail.name} and its ${res.classDetail.units.length} active unit(s).`
      );
    } finally {
      setJoining(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Header ── */}
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Units</Text>
            <Text style={styles.headerSub}>
              Enter a class code to access all units in that class
            </Text>
          </View>
          <TopRightAlertsButton role="student" />
        </View>

        {/* ── Join Class Capsule ── */}
        <View style={styles.joinCapsule}>
          <View style={styles.joinInputWrap}>
            <TextInput
              style={styles.joinInput}
              placeholder="Enter class code"
              placeholderTextColor="#71717a"
              value={joinCode}
              onChangeText={(t) => setJoinCode(t.toUpperCase())}
              autoCapitalize="characters"
              returnKeyType="go"
              onSubmitEditing={handleJoin}
            />
            <TouchableOpacity onPress={handlePaste} style={styles.pasteBtn}>
              <Ionicons name="clipboard-outline" size={16} color="#9ca3af" />
            </TouchableOpacity>
          </View>
          <TouchableOpacity
            style={[styles.joinBtn, (!joinCode.trim() || joining) && { opacity: 0.5 }]}
            onPress={handleJoin}
            disabled={!joinCode.trim() || joining}
          >
            <Text style={styles.joinBtnText}>{joining ? '...' : 'Join'}</Text>
          </TouchableOpacity>
        </View>

        {/* ── Class Titles Horizontal Top Slider (Always visible) ── */}
        {classes && classes.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginBottom: 14 }}
            contentContainerStyle={{ gap: 8 }}
          >
            {classes.map((cls) => {
              const selected = activeClass?.id === cls.id;
              return (
                <TouchableOpacity
                  key={cls.id}
                  style={[styles.classChip, selected && styles.classChipActive]}
                  onPress={() => setActiveClassId(cls.id)}
                >
                  <Text style={[styles.classChipText, selected && styles.classChipTextActive]}>
                    {cls.name}
                  </Text>
                  {cls.isRep && (
                    <View style={styles.repChipDot}>
                      <Text style={styles.repChipDotText}>REP</Text>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        {!classes ? (
          <LoadingIndicator style={{ marginTop: 40 }} />
        ) : !activeClass ? (
          <View style={styles.emptyInner}>
            <Ionicons name="school-outline" size={40} color="#9ca3af" />
            <Text style={styles.emptyTitle}>No classes joined yet</Text>
            <Text style={styles.emptySub}>
              Enter a valid class code above to enroll immediately in your class and all active units.
            </Text>
          </View>
        ) : (
          <>
            {/* ── Class Meta Bar + Manage Class (Rep only) ── */}
            <View style={styles.classMetaBar}>
              <View style={{ flex: 1 }}>
                <Text style={styles.uniLabel}>
                  {activeClass.university} · {activeClass.year} · {activeClass.semester}
                </Text>
                <Text style={styles.classMeta}>
                  Rep: {activeClass.repName} · {activeClass.memberCount} members · {activeClass.units.length} units
                </Text>
              </View>
              {activeClass.isRep && (
                <TouchableOpacity
                  style={styles.manageBtn}
                  onPress={() => setShowManageModal(true)}
                >
                  <Ionicons name="settings-outline" size={14} color="#000" />
                  <Text style={styles.manageBtnText}>Manage Class</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* ── Registered Units Directly on Page (No outer capsule) ── */}
            {activeClass.units.length === 0 ? (
              <View style={styles.emptyInner}>
                <Text style={styles.emptySub}>
                  {activeClass.isRep
                    ? 'Tap Manage Class above to add units, timetable, and invite lecturers.'
                    : 'No units added to this class yet.'}
                </Text>
              </View>
            ) : (
              activeClass.units.map((u) => (
                <TouchableOpacity
                  key={u.id}
                  style={styles.unitFlatCard}
                  activeOpacity={0.75}
                  onPress={() => router.push(`/student/unit/${u.id}` as any)}
                >
                  <View style={styles.unitTop}>
                    <Text style={styles.unitCode}>{u.code}</Text>
                    {u.myGroupName && (
                      <View style={styles.groupBadge}>
                        <Text style={styles.groupBadgeText}>{u.myGroupName}</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.unitTitle}>{u.title}</Text>
                  <Text style={styles.unitDesc} numberOfLines={2}>
                    {u.description}
                  </Text>
                  <View style={styles.unitFooter}>
                    <Text style={styles.unitLecturer}>
                      {u.lecturers.length > 0
                        ? `Lecturer: ${u.lecturers.join(', ')}`
                        : u.inviteStatus === 'pending'
                        ? `Invite pending (${u.invitedEmail})`
                        : 'No lecturer assigned'}
                    </Text>
                    <Ionicons name="chevron-forward" size={16} color="#00ffd0" />
                  </View>
                </TouchableOpacity>
              ))
            )}
          </>
        )}

        <View style={{ height: 88 }} />
      </ScrollView>

      {/* Class Rep Manage Class Modal (only accessible if rep) */}
      <ManageClassModal
        visible={showManageModal}
        classDetail={activeClass}
        onClose={() => setShowManageModal(false)}
        onRefresh={loadClasses}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  scrollContent: { padding: 16 },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  headerTitle: { fontSize: 24, fontWeight: '700', color: '#ffffff' },
  headerSub: { fontSize: 12, color: '#9ca3af', marginTop: 2 },
  createRepBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#18181b',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#00ffd040',
  },
  createRepBtnText: { fontSize: 12, fontWeight: '600', color: '#00ffd0' },

  // Join capsule
  joinCapsule: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  joinInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0c0c0c',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#23232a',
    paddingHorizontal: 12,
  },
  joinInput: {
    flex: 1,
    height: 46,
    color: '#ffffff',
    fontSize: 14,
  },
  pasteBtn: { padding: 6 },
  joinBtn: {
    backgroundColor: '#00ffd0',
    borderRadius: 14,
    paddingHorizontal: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  joinBtnText: { color: '#000000', fontSize: 14, fontWeight: '700' },

  // Switcher
  classChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#0c0c0c',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  classChipActive: {
    backgroundColor: '#00ffd018',
    borderColor: '#00ffd0',
  },
  classChipText: { fontSize: 12, fontWeight: '600', color: '#9ca3af' },
  classChipTextActive: { color: '#00ffd0' },
  repChipDot: {
    backgroundColor: '#818cf830',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  repChipDotText: { fontSize: 9, fontWeight: '700', color: '#c7d2fe' },

  // Capsules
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
  itemDivider: { borderBottomWidth: 1, borderBottomColor: '#1f1f26' },

  // Class Overview
  classTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  uniLabel: { fontSize: 11, fontWeight: '700', color: '#818cf8', letterSpacing: 0.6 },
  className: { fontSize: 18, fontWeight: '700', color: '#ffffff', marginTop: 2 },
  classMeta: { fontSize: 12, color: '#9ca3af', marginTop: 3 },
  manageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#00ffd0',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  manageBtnText: { fontSize: 12, fontWeight: '700', color: '#000000' },
  classStatsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
  },
  statPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#18181b',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  statText: { fontSize: 11, color: '#d1d5db', fontWeight: '500' },

  // Class meta bar & flat unit cards (no outer capsule)
  classMetaBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#1f1f26',
    gap: 10,
  },
  unitFlatCard: {
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#1f1f26',
  },
  // Units
  unitRow: { paddingVertical: 12 },
  unitTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  unitCode: { fontSize: 12, fontWeight: '700', color: '#00ffd0' },
  groupBadge: {
    backgroundColor: '#3b1f5e',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  groupBadgeText: { fontSize: 10, fontWeight: '700', color: '#e9d5ff' },
  unitTitle: { fontSize: 15, fontWeight: '600', color: '#ffffff', marginBottom: 3 },
  unitDesc: { fontSize: 12, color: '#9ca3af', lineHeight: 17, marginBottom: 6 },
  unitFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  unitLecturer: { fontSize: 12, color: '#818cf8' },

  // Empty
  emptyInner: { paddingVertical: 20, alignItems: 'center', gap: 6 },
  emptyTitle: { fontSize: 16, fontWeight: '600', color: '#ffffff' },
  emptySub: { fontSize: 13, color: '#9ca3af', textAlign: 'center', lineHeight: 18 },

  // Create Class Modal
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#0c0c0c',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#ffffff' },
  modalSub: { fontSize: 12, color: '#9ca3af', marginBottom: 14, lineHeight: 17 },
  modalInput: {
    backgroundColor: '#18181b',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#23232a',
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: '#ffffff',
    fontSize: 14,
    marginBottom: 10,
  },
  modalSubmitBtn: {
    backgroundColor: '#00ffd0',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 4,
  },
  modalSubmitText: { color: '#000000', fontSize: 14, fontWeight: '700' },
});
