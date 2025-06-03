import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import React, { useState } from 'react';
import { Alert, Image, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const mockStudent = {
  name: 'Student Name',
  email: 'student@example.com',
  university: 'Skola University',
  major: 'Computer Science',
  phone: '+1234567890',
  bio: 'Motivated learner. Loves collaborating and exploring new ideas.',
  avatar: null,
};

export default function StudentProfilePage() {
  const [profile, setProfile] = useState(mockStudent);
  const [editMode, setEditMode] = useState(false);
  const [settings, setSettings] = useState({
    notifications: true,
    darkMode: false,
    emailUpdates: true,
    showContact: true,
    autoSync: false,
  });

  const handleSave = () => {
    setEditMode(false);
    Alert.alert('Profile Updated', 'Your changes have been saved.');
  };

  return (
    <SafeAreaView style={styles.container}>
      <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View style={styles.avatarCircle}>
            {profile.avatar ? (
              <Image source={{ uri: profile.avatar }} style={styles.avatarImg} />
            ) : (
              <Ionicons name="person" size={48} color="#00ffd0" />
            )}
          </View>
          {editMode ? (
            <TextInput
              style={styles.nameInput}
              value={profile.name}
              onChangeText={name => setProfile({ ...profile, name })}
              placeholder="Full Name"
              placeholderTextColor="#9ca3af"
            />
          ) : (
            <Text style={styles.name}>{profile.name}</Text>
          )}
          <Text style={styles.email}>{profile.email}</Text>
          <Text style={styles.university}>{profile.university}</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>About</Text>
          {editMode ? (
            <TextInput
              style={styles.bioInput}
              value={profile.bio}
              onChangeText={bio => setProfile({ ...profile, bio })}
              placeholder="Bio"
              placeholderTextColor="#9ca3af"
              multiline
            />
          ) : (
            <Text style={styles.bio}>{profile.bio}</Text>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Contact</Text>
          {editMode ? (
            <TextInput
              style={styles.input}
              value={profile.phone}
              onChangeText={phone => setProfile({ ...profile, phone })}
              placeholder="Phone"
              placeholderTextColor="#9ca3af"
            />
          ) : (
            <Text style={styles.contact}>{profile.phone}</Text>
          )}
          <Text style={styles.contact}>{profile.major}</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Settings</Text>
          <View style={styles.settingRow}>
            <Text style={styles.settingLabel}>Push Notifications</Text>
            <Switch
              value={settings.notifications}
              onValueChange={v => setSettings(s => ({ ...s, notifications: v }))}
              thumbColor={settings.notifications ? '#00ffd0' : '#23232a'}
              trackColor={{ true: '#00ffd0', false: '#23232a' }}
            />
          </View>
          <View style={styles.settingRow}>
            <Text style={styles.settingLabel}>Dark Mode</Text>
            <Switch
              value={settings.darkMode}
              onValueChange={v => setSettings(s => ({ ...s, darkMode: v }))}
              thumbColor={settings.darkMode ? '#00ffd0' : '#23232a'}
              trackColor={{ true: '#00ffd0', false: '#23232a' }}
            />
          </View>
          <View style={styles.settingRow}>
            <Text style={styles.settingLabel}>Email Updates</Text>
            <Switch
              value={settings.emailUpdates}
              onValueChange={v => setSettings(s => ({ ...s, emailUpdates: v }))}
              thumbColor={settings.emailUpdates ? '#00ffd0' : '#23232a'}
              trackColor={{ true: '#00ffd0', false: '#23232a' }}
            />
          </View>
          <View style={styles.settingRow}>
            <Text style={styles.settingLabel}>Show Contact Info</Text>
            <Switch
              value={settings.showContact}
              onValueChange={v => setSettings(s => ({ ...s, showContact: v }))}
              thumbColor={settings.showContact ? '#00ffd0' : '#23232a'}
              trackColor={{ true: '#00ffd0', false: '#23232a' }}
            />
          </View>
          <View style={styles.settingRow}>
            <Text style={styles.settingLabel}>Auto Sync</Text>
            <Switch
              value={settings.autoSync}
              onValueChange={v => setSettings(s => ({ ...s, autoSync: v }))}
              thumbColor={settings.autoSync ? '#00ffd0' : '#23232a'}
              trackColor={{ true: '#00ffd0', false: '#23232a' }}
            />
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Account</Text>
          <TouchableOpacity style={styles.accountBtn} onPress={() => Alert.alert('Change Password', 'Password change flow goes here.')}> 
            <Ionicons name="key-outline" size={18} color="#00ffd0" style={{ marginRight: 8 }} />
            <Text style={styles.accountBtnText}>Change Password</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.accountBtn} onPress={() => Alert.alert('Logout', 'You have been logged out.')}> 
            <Ionicons name="log-out-outline" size={18} color="#ff7a7a" style={{ marginRight: 8 }} />
            <Text style={[styles.accountBtnText, { color: '#ff7a7a' }]}>Logout</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.section}>
          {editMode ? (
            <TouchableOpacity style={styles.saveBtn} onPress={handleSave}>
              <Ionicons name="checkmark" size={18} color="#000" style={{ marginRight: 8 }} />
              <Text style={styles.saveBtnText}>Save Changes</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={styles.editBtn} onPress={() => setEditMode(true)}>
              <Ionicons name="pencil" size={18} color="#00ffd0" style={{ marginRight: 8 }} />
              <Text style={styles.editBtnText}>Edit Profile</Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f172a',
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40,
  },
  header: {
    alignItems: 'center',
    marginBottom: 30,
  },
  avatarCircle: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: '#23232a',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    borderWidth: 2,
    borderColor: '#00ffd0',
  },
  avatarImg: {
    width: 90,
    height: 90,
    borderRadius: 45,
  },
  name: {
    fontSize: 22,
    fontWeight: '700',
    color: '#c7d2fe',
    marginBottom: 2,
  },
  nameInput: {
    fontSize: 22,
    fontWeight: '700',
    color: '#c7d2fe',
    marginBottom: 2,
    borderBottomWidth: 1,
    borderColor: '#00ffd0',
    paddingHorizontal: 4,
    paddingVertical: 2,
    width: 180,
    textAlign: 'center',
  },
  email: {
    fontSize: 15,
    color: '#8E8E93',
    marginBottom: 2,
  },
  university: {
    fontSize: 14,
    color: '#818cf8',
    marginBottom: 4,
  },
  section: {
    backgroundColor: 'rgba(30,41,59,0.85)',
    borderRadius: 14,
    padding: 16,
    marginBottom: 18,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#c7d2fe',
    marginBottom: 10,
  },
  bio: {
    fontSize: 15,
    color: '#f3f4f6',
    marginBottom: 6,
  },
  bioInput: {
    fontSize: 15,
    color: '#f3f4f6',
    borderBottomWidth: 1,
    borderColor: '#00ffd0',
    paddingHorizontal: 4,
    paddingVertical: 2,
    marginBottom: 6,
    minHeight: 40,
  },
  input: {
    fontSize: 15,
    color: '#f3f4f6',
    borderBottomWidth: 1,
    borderColor: '#00ffd0',
    paddingHorizontal: 4,
    paddingVertical: 2,
    marginBottom: 6,
  },
  contact: {
    fontSize: 15,
    color: '#f3f4f6',
    marginBottom: 2,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  settingLabel: {
    fontSize: 15,
    color: '#f3f4f6',
  },
  accountBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  accountBtnText: {
    fontSize: 15,
    color: '#f3f4f6',
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#00ffd0',
    borderRadius: 8,
    paddingHorizontal: 18,
    paddingVertical: 8,
    justifyContent: 'center',
  },
  saveBtnText: {
    color: '#23232a',
    fontWeight: '600',
    fontSize: 15,
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 8,
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#00ffd0',
    justifyContent: 'center',
  },
  editBtnText: {
    color: '#00ffd0',
    fontWeight: '600',
    fontSize: 15,
  },
});