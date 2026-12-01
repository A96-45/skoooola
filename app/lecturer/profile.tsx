import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BlurView } from 'expo-blur';
import React, { useEffect, useState } from 'react';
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
import { useAuth } from '@/context/AuthContext';
import { useAppTheme } from '@/context/ThemeContext';
import TopRightAlertsButton from '@/components/ui/TopRightAlertsButton';
import { changeLocalPassword } from '@/services/LocalDatabase';

const LECTURER_PROFILE_KEY = 'skola_lecturer_profile_v1';

export default function LecturerProfilePage() {
  const { user, signOut } = useAuth();
  const { theme } = useAppTheme();
  const profileStorageKey = `${LECTURER_PROFILE_KEY}:${user?.id || 'guest'}`;

  const [editMode, setEditMode] = useState(false);
  const [profile, setProfile] = useState({
    name: user?.name || '',
    email: user?.email || '',
    department: '',
    phone: '',
    bio: '',
  });

  const [pwModal, setPwModal] = useState(false);
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');

  useEffect(() => {
    AsyncStorage.getItem(profileStorageKey).then((raw) => {
      const accountProfile = {
        name: user?.name || '',
        email: user?.email || '',
        department: '',
        phone: '',
        bio: '',
      };
      setProfile(accountProfile);
      if (!raw) return;
      try {
        setProfile({ ...accountProfile, ...JSON.parse(raw) });
      } catch {
        // ignore
      }
    });
  }, [profileStorageKey, user?.email, user?.name]);

  const handleSave = async () => {
    await AsyncStorage.setItem(profileStorageKey, JSON.stringify(profile));
    setEditMode(false);
    Alert.alert('Profile Saved', 'Your lecturer profile has been updated.');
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
          <TopRightAlertsButton role="lecturer" />
        </View>
        {/* Header */}
        <View style={styles.header}>
          <View style={[styles.avatarCircle, { backgroundColor: theme.surface, borderColor: theme.accent }]}>
            <Ionicons name="school" size={42} color={theme.accent} />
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
              Lecturer
            </Text>
          </View>
        </View>

        {/* About & Contact */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <Text style={[styles.sectionTitle, { color: theme.accent }]}>Lecturer Details</Text>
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
                value={profile.department}
                onChangeText={(department) => setProfile({ ...profile, department })}
                placeholder="Department"
                placeholderTextColor={theme.muted}
              />
            </>
          ) : (
            <>
              <Text style={[styles.bodyText, { color: theme.text }]}>{profile.bio}</Text>
              <Text style={[styles.metaLine, { color: theme.subtext }]}>
                {profile.phone} · {profile.department}
              </Text>
            </>
          )}

          {editMode ? (
            <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: theme.accent }]} onPress={handleSave}>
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
