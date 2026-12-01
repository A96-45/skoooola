import { useActiveClass } from '@/context/ActiveClassContext';
import { useApi } from '@/context/ApiContext';
import { useAuth } from '@/context/AuthContext';
import { useAppTheme } from '@/context/ThemeContext';
import TopRightAlertsButton from '@/components/ui/TopRightAlertsButton';
import { changeLocalPassword } from '@/services/LocalDatabase';
import { IS_PRODUCTION } from '@/config/env';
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
  const { setActiveClassId } = useActiveClass();
  const { theme } = useAppTheme();
  const profileStorageKey = `${PROFILE_KEY}:${user?.id || 'guest'}`;

  const [classes, setClasses] = useState<ClassDetail[]>([]);
  const [handoverCode, setHandoverCode] = useState('');
  const [issuedHandoverCode, setIssuedHandoverCode] = useState('');
  const [editMode, setEditMode] = useState(false);
  // Class Rep registration in Settings (single-use, blurs once claimed)
  const [repClaimed, setRepClaimed] = useState(false);
  const [repDevCode, setRepDevCode] = useState('');
  const [repCourseName, setRepCourseName] = useState('');
  const [repUniversity, setRepUniversity] = useState('');
  const [repYear, setRepYear] = useState('');
  const [repSemester, setRepSemester] = useState('');
  const [activatingRep, setActivatingRep] = useState(false);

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
    setRepClaimed(list.some((cls) => cls.isRep));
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
  const repClass = classes.find((c) => c.isRep);

  const handleRegisterAsRep = async () => {
    if (repClaimed) return;
    if (!repDevCode.trim() || !repCourseName.trim() || !repUniversity.trim() || !repSemester.trim() || !repYear) {
      Alert.alert('Missing Details', 'Enter your activation code, university, programme, year, and semester.');
      return;
    }

    setActivatingRep(true);
    try {
      const grant = await api.claimRepGrant({
        devCode: repDevCode,
        courseName: repCourseName,
        university: repUniversity,
        year: repYear,
        semester: repSemester,
        repName: profile.name,
      });
      if (!grant.success || !grant.classDetail) {
        Alert.alert('Activation Failed', grant.error || 'Invalid activation code.');
        return;
      }
      setRepClaimed(true);
      setRepDevCode('');
      setRepCourseName('');
      setRepUniversity('');
      setRepSemester('');
      setActiveClassId(grant.classDetail.id);
      await loadData();
      Alert.alert(
        'Class Rep Activated',
        `${grant.classDetail.name} created. Reloading with Class Rep privileges.`,
        [
          {
            text: 'Continue',
            onPress: () => router.replace('/student/units' as any),
          },
        ]
      );
    } catch (error) {
      Alert.alert('Activation Failed', error instanceof Error ? error.message : 'Could not activate Class Rep access.');
    } finally {
      setActivatingRep(false);
    }
  };

  const handleSaveProfile = async () => {
    await AsyncStorage.setItem(profileStorageKey, JSON.stringify(profile));
    setEditMode(false);
    Alert.alert('Profile Saved', 'Your profile details are updated on this device.');
  };

  const handlePromoteRepClass = async () => {
    if (!repClass) return;
    const res = await api.promoteClassYear(repClass.id);
    if (!res.success) {
      Alert.alert('Notice', res.error || 'Could not promote class year.');
      return;
    }
    await loadData();
    Alert.alert('Class Promoted', `${repClass.programme} moved to ${res.newYear}.`);
  };

  const handleHandover = async () => {
    if (!repClass || !handoverCode.trim()) return;
    const res = await api.redeemRepHandoverCode(repClass.id, handoverCode);
    if (!res.success) {
      Alert.alert('Handover Failed', res.error || 'Invalid handover code.');
      return;
    }
    setHandoverCode('');
    await loadData();
    Alert.alert('Rep Authority Transferred', `Handover applied for ${repClass.name}.`);
  };

  const handleIssueHandoverCode = async () => {
    if (!repClass) return;
    try {
      const code = await api.issueRepHandoverCode(repClass.id);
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
                  onPress={() => handlePromoteRepClass()}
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

        {IS_PRODUCTION ? (
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={[styles.sectionTitle, { color: theme.accent }]}>Class Representative Access</Text>
            <Text style={[styles.helper, { color: theme.subtext }]}>
              Rep activation requires server authorization, which is not configured in this build.
            </Text>
          </View>
        ) : (
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border, overflow: 'hidden' }]}>
          <Text style={[styles.sectionTitle, { color: theme.accent }]}>
            Class Representative Registration
          </Text>
          <Text style={[styles.helper, { color: theme.subtext }]}>
            Activate once with your administrator code to unlock Class Rep privileges.
          </Text>
          <TextInput
            style={[styles.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
            placeholder="Activation Code"
            placeholderTextColor={theme.muted}
            value={repDevCode}
            onChangeText={(t) => setRepDevCode(t.toUpperCase())}
            autoCapitalize="characters"
            editable={!repClaimed}
          />
          <TextInput
            style={[styles.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
            placeholder="Programme / Course Name"
            placeholderTextColor={theme.muted}
            value={repCourseName}
            onChangeText={setRepCourseName}
            editable={!repClaimed}
          />
          <TextInput
            style={[styles.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
            placeholder="University"
            placeholderTextColor={theme.muted}
            value={repUniversity}
            onChangeText={setRepUniversity}
            editable={!repClaimed}
          />
          <TextInput
            style={[styles.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
            placeholder="Semester"
            placeholderTextColor={theme.muted}
            value={repSemester}
            onChangeText={setRepSemester}
            editable={!repClaimed}
          />
          <View style={styles.yearRow}>
            {['Year 1', 'Year 2', 'Year 3', 'Year 4', 'Year 5'].map((y) => (
              <TouchableOpacity
                key={y}
                disabled={repClaimed}
                style={[
                  styles.yearPill,
                  {
                    backgroundColor: repYear === y ? theme.accent + '20' : theme.surface,
                    borderColor: repYear === y ? theme.accent : theme.border,
                  },
                ]}
                onPress={() => setRepYear(y)}
              >
                <Text
                  style={[
                    styles.yearPillText,
                    { color: repYear === y ? theme.accent : theme.subtext },
                  ]}
                >
                  {y}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: theme.accent, opacity: activatingRep ? 0.6 : 1 }]}
            onPress={handleRegisterAsRep}
            disabled={repClaimed || activatingRep}
          >
            <Text style={[styles.primaryBtnText, { color: theme.accentText }]}>
              {activatingRep ? 'Activating...' : 'Activate Class Rep'}
            </Text>
          </TouchableOpacity>

          {repClaimed && (
            <BlurView intensity={45} tint={theme.isDark ? 'dark' : 'light'} style={styles.blurLockOverlay}>
              <Ionicons name="lock-closed" size={24} color={theme.accent} />
              <Text style={[styles.blurLockTitle, { color: theme.text }]}>
                Class Rep Registration Locked
              </Text>
              <Text style={[styles.blurLockSub, { color: theme.subtext }]}>
                Single-use activation already claimed on this device.
              </Text>
            </BlurView>
          )}
          </View>
        )}

        {/* Rep-Only Handover Section */}
        {!IS_PRODUCTION && isRepUser && repClass && (
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.accent + '50' }]}>
            <Text style={[styles.sectionTitle, { color: theme.accent }]}>Class Rep Tools</Text>
            <Text style={[styles.helper, { color: theme.subtext }]}>
              Issue a single-use code for an enrolled student to take over Rep authority.
            </Text>
            <TouchableOpacity
              style={[styles.outlineBtn, { borderColor: theme.accent }]}
              onPress={handleIssueHandoverCode}
            >
              <Text style={[styles.outlineBtnText, { color: theme.accent }]}>Generate Handover Code</Text>
            </TouchableOpacity>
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
