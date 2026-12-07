import { useApi } from '@/context/ApiContext';
import { useAuth } from '@/context/AuthContext';
import { useAppTheme } from '@/context/ThemeContext';
import TopRightAlertsButton from '@/components/ui/TopRightAlertsButton';
import { changeLocalPassword } from '@/services/LocalDatabase';
import type { ClassDetail } from '@/services/apiClient';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BlurView } from 'expo-blur';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const PROFILE_KEY = 'skola_student_profile_v1';

export default function StudentProfilePage() {
  const { user, signOut } = useAuth();
  const api = useApi();
  const router = useRouter();
  const { theme } = useAppTheme();
  const profileStorageKey = `${PROFILE_KEY}:${user?.id || 'guest'}`;

  const [classes, setClasses] = useState<ClassDetail[]>([]);
  const [handoverCode, setHandoverCode] = useState('');
  const [issuedHandoverCode, setIssuedHandoverCode] = useState('');
  const [editMode, setEditMode] = useState(false);
  const [handoverClassId, setHandoverClassId] = useState('');

  const [profile, setProfile] = useState({
    name: user?.name || '',
    email: user?.email || '',
    university: '',
    major: '',
    phone: '',
    bio: '',
  });

  // Change Password modal
  const [pwModal, setPwModal] = useState(false);
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');

  const fetchProfileData = useCallback(async () => Promise.all([
      api.fetchMyClassDetails(),
      AsyncStorage.getItem(profileStorageKey),
  ]), [api, profileStorageKey]);

  const applyProfileData = useCallback(([list, savedProfile]: Awaited<ReturnType<typeof fetchProfileData>>) => {
    setClasses(list);
    const accountProfile = {
      name: user?.name || '',
      email: user?.email || '',
      university: '',
      major: '',
      phone: '',
      bio: '',
    };
    setProfile(accountProfile);
    if (savedProfile) {
      try {
        setProfile({ ...accountProfile, ...JSON.parse(savedProfile) });
      } catch {
        // ignore
      }
    }
  }, [user?.email, user?.name]);

  const loadData = useCallback(async () => {
    applyProfileData(await fetchProfileData());
  }, [applyProfileData, fetchProfileData]);

  useEffect(() => {
    let active = true;
    fetchProfileData()
      .then((data) => {
        if (active) applyProfileData(data);
      })
      .catch((error) => {
        if (active) {
          Alert.alert('Profile Load Failed', error instanceof Error ? error.message : 'Could not load your profile.');
        }
      });
    return () => {
      active = false;
    };
  }, [applyProfileData, fetchProfileData]);

  const isRepUser = classes.some((c) => c.isRep);
  const selectedHandoverClass =
    classes.find((cls) => cls.id === handoverClassId) || classes[0] || null;

  const handleSaveProfile = async () => {
    await AsyncStorage.setItem(profileStorageKey, JSON.stringify(profile));
    setEditMode(false);
    Alert.alert('Profile Saved', 'Your profile details are updated on this device.');
  };

  const handlePromoteRepClass = async (classId: string) => {
    const cls = classes.find((item) => item.id === classId);
    if (!cls) return;
    const res = await api.promoteClassYear(cls.id);
    if (!res.success) {
      Alert.alert('Notice', res.error || 'Could not promote class year.');
      return;
    }
    await loadData();
    Alert.alert('Class Promoted', `${cls.programme} moved to ${res.newYear}.`);
  };

  const handleHandover = async () => {
    if (!selectedHandoverClass || !handoverCode.trim()) return;
    const res = await api.redeemRepHandoverCode(selectedHandoverClass.id, handoverCode);
    if (!res.success) {
      Alert.alert('Handover Failed', res.error || 'Invalid handover code.');
      return;
    }
    setHandoverCode('');
    await loadData();
    Alert.alert('Rep Authority Transferred', `Handover applied for ${selectedHandoverClass.name}.`);
  };

  const handleIssueHandoverCode = async () => {
    if (!selectedHandoverClass?.isRep) return;
    try {
      const code = await api.issueRepHandoverCode(selectedHandoverClass.id);
      setIssuedHandoverCode(code);
    } catch (error) {
      Alert.alert('Could Not Generate Code', error instanceof Error ? error.message : 'Could not create a handover code.');
    }
  };

  const handleLeaveClass = (cls: ClassDetail) => {
    Alert.alert('Leave Class', `Leave ${cls.name}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave',
        style: 'destructive',
        onPress: async () => {
          await api.leaveClass(cls.id);
          await loadData();
        },
      },
    ]);
  };

  const handleChangePassword = async () => {
    if (!oldPw || newPw.length < 6) {
      Alert.alert('Invalid Input', 'New password must be at least 6 characters.');
      return;
    }
    if (newPw !== confirmPw) {
      Alert.alert('Mismatch', 'New passwords do not match.');
      return;
    }
    try {
      await changeLocalPassword(oldPw, newPw);
      setPwModal(false);
      setOldPw('');
      setNewPw('');
      setConfirmPw('');
      Alert.alert('Password Updated', 'Your local account password has been changed.');
    } catch (error) {
      Alert.alert('Password Update Failed', error instanceof Error ? error.message : 'Could not change your password.');
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      {theme.isDark && (
        <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />
      )}

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={{ alignItems: 'flex-end', marginBottom: 4 }}>
          <TopRightAlertsButton role="student" />
        </View>
        {/* Header */}
        <View style={styles.header}>
          <View style={[styles.avatarCircle, { backgroundColor: theme.surface, borderColor: theme.accent }]}>
            <Ionicons name="person" size={44} color={theme.accent} />
          </View>
          {editMode ? (
            <TextInput
              style={[styles.nameInput, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
              value={profile.name}
              onChangeText={(name) => setProfile({ ...profile, name })}
              placeholder="Full Name"
              placeholderTextColor={theme.muted}
            />
          ) : (
            <Text style={[styles.name, { color: theme.text }]}>{profile.name}</Text>
          )}
          <Text style={[styles.subline, { color: theme.subtext }]}>{profile.email}</Text>
          <View style={[styles.rolePill, { backgroundColor: theme.accent + '20' }]}>
            <Text style={[styles.rolePillText, { color: theme.accent }]}>
              {isRepUser ? 'Class Representative' : 'Student'}
            </Text>
          </View>
        </View>

        {/* About & Contact */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <Text style={[styles.sectionTitle, { color: theme.accent }]}>Profile Details</Text>
          {editMode ? (
            <>
              <TextInput
                style={[styles.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
                value={profile.bio}
                onChangeText={(bio) => setProfile({ ...profile, bio })}
                placeholder="Bio"
                placeholderTextColor={theme.muted}
                multiline
              />
              <TextInput
                style={[styles.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
                value={profile.phone}
                onChangeText={(phone) => setProfile({ ...profile, phone })}
                placeholder="Phone"
                placeholderTextColor={theme.muted}
              />
              <TextInput
                style={[styles.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
                value={profile.major}
                onChangeText={(major) => setProfile({ ...profile, major })}
                placeholder="Programme / Major"
                placeholderTextColor={theme.muted}
              />
            </>
          ) : (
            <>
              <Text style={[styles.bodyText, { color: theme.text }]}>{profile.bio}</Text>
              <Text style={[styles.metaLine, { color: theme.subtext }]}>
                {profile.phone} · {profile.major}
              </Text>
            </>
          )}

          {editMode ? (
            <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: theme.accent }]} onPress={handleSaveProfile}>
              <Text style={[styles.primaryBtnText, { color: theme.accentText }]}>Save Profile</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[styles.outlineBtn, { borderColor: theme.accent }]}
              onPress={() => setEditMode(true)}
            >
              <Ionicons name="pencil" size={16} color={theme.accent} />
              <Text style={[styles.outlineBtnText, { color: theme.accent }]}>Edit Profile</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Local-only storage status */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <Text style={[styles.sectionTitle, { color: theme.accent }]}>Local Testing</Text>
          <Text style={[styles.helper, { color: theme.subtext }]}>
            Accounts and academic data are stored on this device. They are not shared across devices; cloud sync, push delivery, and email summaries are not configured.
          </Text>
        </View>

        {/* Enrolled Classes */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <Text style={[styles.sectionTitle, { color: theme.accent }]}>My Classes</Text>

          {classes.length === 0 && (
            <Text style={[styles.helper, { color: theme.subtext }]}>
              You have not joined a class yet.
            </Text>
          )}
          {classes.map((cls) => (
            <View key={cls.id} style={[styles.classRow, { borderTopColor: theme.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.settingLabel, { color: theme.text }]}>{cls.name}</Text>
                <Text style={{ fontSize: 12, color: theme.subtext }}>
                  {[cls.year, `${cls.units.length} units`].filter(Boolean).join(' · ')}
                </Text>
              </View>
              {cls.isRep && (
                <TouchableOpacity
                  style={[styles.smallAction, { borderColor: theme.accent, marginRight: 12 }]}
                  onPress={() => handlePromoteRepClass(cls.id)}
                >
                  <Text style={{ color: theme.accent, fontSize: 12, fontWeight: '700' }}>Promote</Text>
                </TouchableOpacity>
              )}
              {!cls.isRep && (
                <TouchableOpacity onPress={() => handleLeaveClass(cls)}>
                  <Text style={{ color: '#f87171', fontSize: 12, fontWeight: '600' }}>Leave</Text>
                </TouchableOpacity>
              )}
            </View>
          ))}
        </View>

        {classes.length > 0 && (
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.accent + '50' }]}>
            <Text style={[styles.sectionTitle, { color: theme.accent }]}>Class Rep Tools</Text>
            <Text style={[styles.helper, { color: theme.subtext }]}>
              Select a class to issue or redeem a single-use Rep handover code.
            </Text>
            <View style={styles.yearRow}>
              {classes.map((cls) => (
                <TouchableOpacity
                  key={cls.id}
                  style={[
                    styles.yearPill,
                    {
                      backgroundColor: selectedHandoverClass?.id === cls.id ? theme.accent + '20' : theme.surface,
                      borderColor: selectedHandoverClass?.id === cls.id ? theme.accent : theme.border,
                    },
                  ]}
                  onPress={() => {
                    setHandoverClassId(cls.id);
                    setIssuedHandoverCode('');
                  }}
                >
                  <Text style={[styles.yearPillText, { color: selectedHandoverClass?.id === cls.id ? theme.accent : theme.subtext }]}>
                    {cls.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            {selectedHandoverClass?.isRep && (
              <TouchableOpacity
                style={[styles.outlineBtn, { borderColor: theme.accent }]}
                onPress={handleIssueHandoverCode}
              >
                <Text style={[styles.outlineBtnText, { color: theme.accent }]}>Generate Handover Code</Text>
              </TouchableOpacity>
            )}
            {!!issuedHandoverCode && (
              <Text selectable style={[styles.metaLine, { color: theme.text }]}>
                Share this code with the next Rep: {issuedHandoverCode}
              </Text>
            )}
            <TextInput
              style={[styles.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
              placeholder="Handover code"
              placeholderTextColor={theme.muted}
              value={handoverCode}
              onChangeText={(t) => setHandoverCode(t.toUpperCase())}
              autoCapitalize="characters"
            />
            <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: theme.accent }]} onPress={handleHandover}>
              <Text style={[styles.primaryBtnText, { color: theme.accentText }]}>Apply Rep Handover</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Account */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <Text style={[styles.sectionTitle, { color: theme.accent }]}>Account</Text>
          <TouchableOpacity
            style={[styles.accountBtn, { backgroundColor: theme.surface }]}
            onPress={() => router.push('/student/class-rep-activation' as any)}
          >
            <Ionicons name="school-outline" size={18} color={theme.accent} />
            <Text style={[styles.accountBtnText, { color: theme.text }]}>Class Rep access</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.accountBtn, { backgroundColor: theme.surface }]}
            onPress={() => setPwModal(true)}
          >
            <Ionicons name="key-outline" size={18} color={theme.accent} />
            <Text style={[styles.accountBtnText, { color: theme.text }]}>Change Password</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.accountBtn, { backgroundColor: theme.surface, marginBottom: 0 }]}
            onPress={signOut}
          >
            <Ionicons name="log-out-outline" size={18} color="#f87171" />
            <Text style={[styles.accountBtnText, { color: '#f87171' }]}>Logout</Text>
          </TouchableOpacity>
        </View>

        <View style={{ height: 96 }} />
      </ScrollView>

      {/* Change Password Modal */}
      <Modal visible={pwModal} transparent animationType="fade" onRequestClose={() => setPwModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={[styles.sectionTitle, { color: theme.text, marginBottom: 12 }]}>Change Password</Text>
            <TextInput
              style={[styles.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
              placeholder="Current password"
              placeholderTextColor={theme.muted}
              secureTextEntry
              value={oldPw}
              onChangeText={setOldPw}
            />
            <TextInput
              style={[styles.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
              placeholder="New password (min 6 chars)"
              placeholderTextColor={theme.muted}
              secureTextEntry
              value={newPw}
              onChangeText={setNewPw}
            />
            <TextInput
              style={[styles.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
              placeholder="Confirm new password"
              placeholderTextColor={theme.muted}
              secureTextEntry
              value={confirmPw}
              onChangeText={setConfirmPw}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                style={[styles.primaryBtn, { flex: 1, backgroundColor: theme.surface }]}
                onPress={() => setPwModal(false)}
              >
                <Text style={{ color: theme.subtext, fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, { flex: 1, backgroundColor: theme.accent }]}
                onPress={handleChangePassword}
              >
                <Text style={[styles.primaryBtnText, { color: theme.accentText }]}>Update</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { padding: 16 },
  header: { alignItems: 'center', marginBottom: 20, paddingTop: 6 },
  avatarCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  name: { fontSize: 22, fontWeight: '700', marginBottom: 2 },
  nameInput: {
    fontSize: 18,
    fontWeight: '700',
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    width: '80%',
    textAlign: 'center',
    marginBottom: 6,
  },
  subline: { fontSize: 13, marginBottom: 8 },
  rolePill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999 },
  rolePillText: { fontSize: 12, fontWeight: '700' },
  card: {
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
  },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 8 },
  helper: { fontSize: 12, marginBottom: 10 },
  themeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  themeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  themeDot: { width: 10, height: 10, borderRadius: 5 },
  themeChipText: { fontSize: 12, fontWeight: '600' },
  bodyText: { fontSize: 14, lineHeight: 20, marginBottom: 6 },
  metaLine: { fontSize: 12, marginBottom: 12 },
  input: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    marginBottom: 10,
  },
  yearRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  yearPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  yearPillText: { fontSize: 11, fontWeight: '600' },
  blurLockOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  blurLockTitle: { fontSize: 15, fontWeight: '700', marginTop: 8 },
  blurLockSub: { fontSize: 12, textAlign: 'center', marginTop: 4 },
  primaryBtn: {
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryBtnText: { fontSize: 14, fontWeight: '700' },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
  },
  outlineBtnText: { fontSize: 14, fontWeight: '700' },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  settingLabel: { fontSize: 14, fontWeight: '500' },
  smallAction: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  classRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 10,
    marginTop: 8,
    borderTopWidth: 1,
  },
  accountBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 13,
    borderRadius: 12,
    marginBottom: 8,
  },
  accountBtnText: { fontSize: 14, fontWeight: '600' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
  },
});
