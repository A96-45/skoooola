import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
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
  const insets = useSafeAreaInsets();
  const { activeClassId, setActiveClassId } = useActiveClass();
  const [classes, setClasses] = useState<ClassDetail[] | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [showJoinForm, setShowJoinForm] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const activeClassIdRef = useRef(activeClassId);

  // Modals
  const [showManageModal, setShowManageModal] = useState(false);

  useEffect(() => {
    activeClassIdRef.current = activeClassId;
  }, [activeClassId]);

  const applyClasses = useCallback((list: ClassDetail[]) => {
    setClasses(list);
    if (
      list.length > 0 &&
      (!activeClassIdRef.current || !list.some((c) => c.id === activeClassIdRef.current))
    ) {
      activeClassIdRef.current = list[0].id;
      setActiveClassId(list[0].id);
    }
  }, [setActiveClassId]);

  const loadClasses = useCallback(async (isActive: () => boolean = () => true) => {
    setLoadError(null);
    try {
      const cached = await api.fetchCachedMyClassDetails();
      if (cached && isActive()) applyClasses(cached);
    } catch (error) {
      if (isActive()) {
        setLoadError(error instanceof Error ? error.message : 'Could not load saved classes.');
      }
    }

    try {
      const latest = await api.fetchMyClassDetails();
      if (isActive()) {
        applyClasses(latest);
        setLoadError(null);
      }
    } catch (error) {
      if (isActive()) {
        setLoadError(error instanceof Error ? error.message : 'Could not refresh your classes.');
      }
    }
  }, [api, applyClasses]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadClasses(() => active);
      return () => {
        active = false;
      };
    }, [loadClasses])
  );

  const activeClass =
    classes?.find((c) => c.id === activeClassId) || classes?.[0] || null;

  useEffect(() => {
    if (!activeClass) return;
    let active = true;
    const warmUnitWorkspaces = async () => {
      for (let offset = 0; offset < activeClass.units.length; offset += 3) {
        const batch = activeClass.units.slice(offset, offset + 3);
        await Promise.all(batch.map((unit) => api.fetchCachedStudentUnitWorkspace(unit.id).catch(() => null)));
        if (!active) return;
      }
    };
    void warmUnitWorkspaces();
    return () => { active = false; };
  }, [activeClass?.id, api]);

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
      setShowJoinForm(false);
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
            <Text style={styles.headerSub}>Your units</Text>
          </View>
          <TopRightAlertsButton role="student" />
        </View>

        {/* ── Join Class Capsule ── */}
        {classes && (classes.length === 0 || showJoinForm) ? (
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
            {classes.length > 0 && (
              <TouchableOpacity onPress={() => setShowJoinForm(false)} style={styles.pasteBtn} accessibilityLabel="Close join form">
                <Ionicons name="close" size={17} color="#9ca3af" />
              </TouchableOpacity>
            )}
          </View>
          <TouchableOpacity
            style={[styles.joinBtn, (!joinCode.trim() || joining) && { opacity: 0.5 }]}
            onPress={handleJoin}
            disabled={!joinCode.trim() || joining}
          >
            <Text style={styles.joinBtnText}>{joining ? '...' : 'Join'}</Text>
          </TouchableOpacity>
        </View>
        ) : null}

        {/* ── Class Titles Horizontal Top Slider (Always visible) ── */}
        {classes && classes.length > 1 && (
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

        {loadError && classes && (
          <Text style={{ color: '#fca5a5', marginBottom: 10 }}>
            Showing saved information. {loadError}
          </Text>
        )}

        {!classes ? (
          loadError ? (
            <View style={styles.emptyInner}>
              <Text style={styles.emptySub}>{loadError}</Text>
              <TouchableOpacity onPress={() => void loadClasses()}>
                <Text style={{ color: '#00ffd0', fontWeight: '700' }}>Try again</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <LoadingIndicator style={{ marginTop: 40 }} />
          )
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
            {activeClass.units.length === 0 ? (
              <View style={styles.emptyInner}>
                <Text style={styles.emptySub}>
                  {activeClass.isRep
                    ? 'No units have been added yet.'
                    : 'No units are showing for this class. Re-enter its join code below to refresh your enrollment, or ask your Class Rep to restore access.'}
                </Text>
              </View>
            ) : (
              activeClass.units.map((u) => (
                <TouchableOpacity
                  key={u.id}
                  style={styles.unitCard}
                  activeOpacity={0.75}
                  onPress={() => router.push(`/student/unit/${u.id}` as any)}
                >
                  <Text style={styles.unitCode}>{u.code}</Text>
                  <Text style={styles.unitTitle} numberOfLines={1}>{u.title}</Text>
                  <View style={styles.unitFooter}>
                    <Text style={styles.unitLecturer}>
                      {u.lecturers.filter((name) => !name.includes('@')).length > 0
                        ? u.lecturers.filter((name) => !name.includes('@')).join(', ')
                        : u.inviteStatus === 'pending'
                        ? 'Lecturer invitation pending'
                        : u.inviteStatus === 'accepted'
                        ? 'Lecturer name unavailable'
                        : u.inviteStatus === 'declined'
                        ? 'Lecturer invitation declined'
                        : 'Lecturer not assigned'}
                    </Text>
                    <Ionicons name="chevron-forward" size={16} color="#00ffd0" />
                  </View>
                </TouchableOpacity>
              ))
            )}
          </>
        )}

        {!!classes?.length && !showJoinForm && (
          <TouchableOpacity
            style={styles.joinClassLink}
            onPress={() => setShowJoinForm(true)}
            activeOpacity={0.75}
          >
            <Ionicons name="add-circle-outline" size={17} color="#00ffd0" />
            <Text style={styles.joinClassLinkText}>Join or restore a class</Text>
          </TouchableOpacity>
        )}

        <View style={{ height: 88 }} />
      </ScrollView>

      {activeClass?.isRep && (
        <TouchableOpacity
          style={[styles.manageFloating, { bottom: Math.max(insets.bottom, 12) + 66 }]}
          onPress={() => setShowManageModal(true)}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Manage class"
        >
          <Ionicons name="settings-outline" size={16} color="#000000" />
          <Text style={styles.manageFloatingText}>Manage</Text>
        </TouchableOpacity>
      )}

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
  joinClassLink: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    marginBottom: 10,
  },
  joinClassLinkText: { color: '#9ca3af', fontSize: 12, fontWeight: '600' },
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

  // Minimal unit capsules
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
  unitCard: {
    backgroundColor: '#090909',
    borderRadius: 12,
    padding: 13,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#202024',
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
  manageFloating: {
    position: 'absolute', right: 18, bottom: 14, zIndex: 5,
    flexDirection: 'row', alignItems: 'center', gap: 7,
    backgroundColor: '#00ffd0', paddingHorizontal: 15, paddingVertical: 12,
    borderRadius: 999, elevation: 5,
  },
  manageFloatingText: { color: '#000000', fontSize: 13, fontWeight: '700' },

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
