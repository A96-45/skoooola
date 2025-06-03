import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const mockLecturer = {
  name: 'Dr. Jane Doe',
  email: 'jane.doe@university.edu',
  department: 'Computer Science',
  university: 'Skola University',
  phone: '+1234567890',
  bio: 'Passionate about teaching and technology. Loves helping students succeed.',
  avatar: null,
};

export default function LecturerProfilePage() {
  const [profile, setProfile] = useState(mockLecturer);
  const [editMode, setEditMode] = useState(false);
  const [settings, setSettings] = useState({
    notifications: true,
    darkMode: true,
    emailUpdates: false,
    showContact: true,
    autoSync: true,
  });

  const handleSave = () => {
    setEditMode(false);
    Alert.alert('Profile Updated', 'Your changes have been saved.');
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View style={styles.avatarCircle}>
            <Ionicons name="person" size={48} color="#00ffd0" />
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
          <Text style={styles.contact}>{profile.department}</Text>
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
              <Ionicons name="create-outline" size={18} color="#00ffd0" style={{ marginRight: 8 }} />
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
    backgroundColor: '#18181b',
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 100,
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
  },
  avatarCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#23232a',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  name: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 2,
  },
  nameInput: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 2,
    borderBottomWidth: 1,
    borderColor: '#23232a',
    width: 200,
    textAlign: 'center',
  },
  email: {
    color: '#9ca3af',
    fontSize: 14,
    marginBottom: 2,
  },
  university: {
    color: '#8b5cf6',
    fontSize: 14,
    marginBottom: 2,
  },
  section: {
    backgroundColor: '#23232a',
    borderRadius: 14,
    padding: 16,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: '#2d2d36',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#00ffd0',
    marginBottom: 8,
  },
  bio: {
    color: '#9ca3af',
    fontSize: 14,
    marginBottom: 2,
  },
  bioInput: {
    color: '#fff',
    fontSize: 14,
    borderWidth: 1,
    borderColor: '#23232a',
    borderRadius: 8,
    padding: 8,
    marginBottom: 2,
    minHeight: 60,
    textAlignVertical: 'top',
  },
  contact: {
    color: '#9ca3af',
    fontSize: 14,
    marginBottom: 2,
  },
  input: {
    color: '#fff',
    fontSize: 14,
    borderWidth: 1,
    borderColor: '#23232a',
    borderRadius: 8,
    padding: 8,
    marginBottom: 8,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  settingLabel: {
    color: '#fff',
    fontSize: 14,
  },
  accountBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
  },
  accountBtnText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: 'bold',
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#18181b',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#00ffd0',
    justifyContent: 'center',
  },
  editBtnText: {
    color: '#00ffd0',
    fontWeight: 'bold',
    fontSize: 15,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#00ffd0',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    justifyContent: 'center',
  },
  saveBtnText: {
    color: '#000',
    fontWeight: 'bold',
    fontSize: 15,
  },
});
