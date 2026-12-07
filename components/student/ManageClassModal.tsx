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
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useApi } from '../../context/ApiContext';
import { useAuth } from '../../context/AuthContext';
import type { ClassDetail, LessonHistoryEntry, WeeklyLesson } from '../../services/apiClient';

type ManageTab = 'units' | 'overview' | 'members' | 'history' | 'notices';

interface ManageClassModalProps {
  visible: boolean;
  classDetail: ClassDetail | null;
  onClose: () => void;
  onRefresh: () => Promise<void>;
}

const DAYS: WeeklyLesson['day'][] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function ManageClassModal({
  visible,
  classDetail,
  onClose,
  onRefresh,
}: ManageClassModalProps) {
  const api = useApi();
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<ManageTab>('units');
  const [removingMemberId, setRemovingMemberId] = useState<string | null>(null);

  // Unified One-Popup Add Unit state (Name, Code, Day, Time, Venue, Lecturer Email)
  const [unitCode, setUnitCode] = useState('');
  const [unitTitle, setUnitTitle] = useState('');
  const [lessonDay, setLessonDay] = useState<WeeklyLesson['day']>('Mon');
  const [lessonStart, setLessonStart] = useState('08:00');
  const [lessonEnd, setLessonEnd] = useState('10:00');
  const [lessonVenue, setLessonVenue] = useState('');
  const [lecturerEmail, setLecturerEmail] = useState('');

  // Announcement state
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [history, setHistory] = useState<LessonHistoryEntry[]>([]);

  useEffect(() => {
    if (visible) {
      api.fetchClassLessonHistory().then(setHistory);
    }
  }, [api, visible]);

  if (!classDetail || !classDetail.isRep) return null;

  const handleCopyCode = async () => {
    await Clipboard.setStringAsync(classDetail.joinCode);
    Alert.alert('Copied', `Class code ${classDetail.joinCode} copied to clipboard.`);
  };

  const handleRotateCode = async () => {
    const nextCode = await api.rotateClassJoinCode(classDetail.id);
    await onRefresh();
    Alert.alert('Code Rotated', `New join code is ${nextCode}. Existing members remain enrolled.`);
  };

  const executeCreateUnit = async () => {
    const res = await api.addUnitWithScheduleAndInvite(classDetail.id, {
      code: unitCode,
      title: unitTitle,
      day: lessonDay,
      startTime: lessonStart,
      endTime: lessonEnd,
      venue: lessonVenue,
      lecturerEmail,
    });
    if (!res.success) {
      Alert.alert('Missing Fields', res.error || 'Please fill in unit code, name, and venue.');
      return;
    }
    setUnitCode('');
    setUnitTitle('');
    setLessonVenue('');
    setLecturerEmail('');
    await onRefresh();
    Alert.alert(
      'Unit Created',
      'Unit added to Registered Units, timetable updated, and lecturer invitation sent.'
    );
  };

  const handleCreateUnitAllInOne = async () => {
    // Check cross-unit clash warning (Spec §9)
    const clashUnit = classDetail.units.find((u) =>
      u.lessons.some(
        (l) =>
          l.day === lessonDay &&
          !(lessonEnd <= l.startTime || lessonStart >= l.endTime)
      )
    );
    if (clashUnit) {
      Alert.alert(
        'Timetable Clash Warning',
        `${lessonDay} ${lessonStart}–${lessonEnd} overlaps with ${clashUnit.code} (${clashUnit.title}). Proceed with override?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Override & Save', onPress: executeCreateUnit },
        ]
      );
      return;
    }
    await executeCreateUnit();
  };

  const handleToggleExclusion = async (memberId: string, unitId: string) => {
    await api.toggleUnitExclusion(classDetail.id, memberId, unitId);
    await onRefresh();
  };

  const handlePostAnnouncement = async () => {
    if (!noticeTitle.trim() || !noticeBody.trim()) {
      Alert.alert('Missing fields', 'Enter an announcement title and message.');
      return;
    }
    await api.postClassAnnouncement(classDetail.id, noticeTitle, noticeBody);
    setNoticeTitle('');
    setNoticeBody('');
    await onRefresh();
    Alert.alert('Published', 'Class-wide announcement sent to Alerts.');
  };

  const handleRemoveMember = (memberId: string, name: string) => {
    Alert.alert('Remove Member', `Remove ${name} from ${classDetail.name}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          if (removingMemberId) return;
          setRemovingMemberId(memberId);
          try {
            await api.removeClassMember(classDetail.id, memberId);
            let refreshed = true;
            try { await onRefresh(); } catch { refreshed = false; }
            Alert.alert(
              'Member removed',
              `${name} no longer has access to this class or its units.${classDetail.joinCode ? ` They can rejoin with code ${classDetail.joinCode}.` : ''}${refreshed ? '' : ' The roster will refresh next time you open Manage Class.'}`,
            );
          } catch (error) {
            Alert.alert(
              'Could not remove member',
              error instanceof Error ? error.message : 'Check your connection and try again.',
            );
          } finally {
            setRemovingMemberId(null);
          }
        },
      },
    ]);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <View style={styles.repBadge}>
              <Ionicons name="shield-checkmark" size={12} color="#00ffd0" />
              <Text style={styles.repBadgeText}>CLASS REP CONSOLE</Text>
            </View>
            <Text style={styles.headerTitle} numberOfLines={1}>
              Manage {classDetail.name}
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={22} color="#fff" />
          </TouchableOpacity>
        </View>

        {/* Sub-tabs (Lecturers merged into Add Unit!) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.tabBar}
          contentContainerStyle={styles.tabBarContent}
        >
          {(
            [
              { key: 'units', label: 'Add Unit & Schedule' },
              { key: 'overview', label: 'Join Code' },
              { key: 'members', label: 'Members & Exclusions' },
              { key: 'history', label: 'Lesson History' },
              { key: 'notices', label: 'Announcements' },
            ] as { key: ManageTab; label: string }[]
          ).map((t) => (
            <TouchableOpacity
              key={t.key}
              style={[styles.tabPill, activeTab === t.key && styles.tabPillActive]}
              onPress={() => setActiveTab(t.key)}
            >
              <Text
                style={[
                  styles.tabPillText,
                  activeTab === t.key && styles.tabPillTextActive,
                ]}
              >
                {t.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          {activeTab === 'units' && (
            <View style={styles.capsule}>
              <Text style={styles.capsuleTitle}>Add Unit (All-in-One)</Text>
              <Text style={styles.helperText}>
                Add the unit name, code, day, time, venue, and lecturer email in one step. Students are enrolled automatically and the lecturer is invited.
              </Text>
              <TextInput
                style={styles.input}
                placeholder="Unit Code (e.g. CS320)"
                placeholderTextColor="#71717a"
                value={unitCode}
                onChangeText={(t) => setUnitCode(t.toUpperCase())}
                autoCapitalize="characters"
              />
              <TextInput
                style={styles.input}
                placeholder="Unit Name (e.g. Distributed Systems)"
                placeholderTextColor="#71717a"
                value={unitTitle}
                onChangeText={setUnitTitle}
              />

              <Text style={styles.fieldLabel}>Day</Text>
              <View style={styles.daysRow}>
                {DAYS.map((d) => (
                  <TouchableOpacity
                    key={d}
                    style={[styles.dayChip, lessonDay === d && styles.selectChipActive]}
                    onPress={() => setLessonDay(d)}
                  >
                    <Text
                      style={[
                        styles.selectChipText,
                        lessonDay === d && styles.selectChipTextActive,
                      ]}
                    >
                      {d}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.timeRow}>
                <TextInput
                  style={[styles.input, { flex: 1, marginRight: 8 }]}
                  placeholder="Start (08:00)"
                  placeholderTextColor="#71717a"
                  value={lessonStart}
                  onChangeText={setLessonStart}
                />
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  placeholder="End (10:00)"
                  placeholderTextColor="#71717a"
                  value={lessonEnd}
                  onChangeText={setLessonEnd}
                />
              </View>

              <TextInput
                style={styles.input}
                placeholder="Venue (e.g. LH 1 or Online – Zoom)"
                placeholderTextColor="#71717a"
                value={lessonVenue}
                onChangeText={setLessonVenue}
              />

              <TextInput
                style={styles.input}
                placeholder="Invite Lecturer Email (e.g. dr.smith@uni.edu)"
                placeholderTextColor="#71717a"
                keyboardType="email-address"
                autoCapitalize="none"
                value={lecturerEmail}
                onChangeText={setLecturerEmail}
              />

              <TouchableOpacity style={styles.primaryBtn} onPress={handleCreateUnitAllInOne}>
                <Text style={styles.primaryBtnText}>Create Unit & Invite Lecturer</Text>
              </TouchableOpacity>
            </View>
          )}

          {activeTab === 'overview' && (
            <View style={styles.capsule}>
              <Text style={styles.capsuleTitle}>Class Join Code</Text>
              <Text style={styles.helperText}>
                Share this code with students. Valid codes enroll students immediately into the class and all registered units.
              </Text>
              <View style={styles.codeBox}>
                <Text style={styles.codeText}>{classDetail.joinCode}</Text>
                <View style={styles.codeActions}>
                  <TouchableOpacity style={styles.smallBtn} onPress={handleCopyCode}>
                    <Ionicons name="copy-outline" size={16} color="#00ffd0" />
                    <Text style={styles.smallBtnText}>Copy</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.smallBtn} onPress={handleRotateCode}>
                    <Ionicons name="refresh" size={16} color="#818cf8" />
                    <Text style={[styles.smallBtnText, { color: '#818cf8' }]}>Rotate</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.infoGrid}>
                <Text style={styles.infoLine}>University: {classDetail.university}</Text>
                <Text style={styles.infoLine}>Programme: {classDetail.programme}</Text>
                <Text style={styles.infoLine}>
                  Period: {classDetail.year} · {classDetail.semester}
                </Text>
                <Text style={styles.infoLine}>Members: {classDetail.memberCount}</Text>
              </View>

              <TouchableOpacity
                style={[styles.primaryBtn, { marginTop: 14, backgroundColor: '#818cf8' }]}
                onPress={() => {
                  Alert.alert(
                    'Move to Next Academic Year',
                    `Promote ${classDetail.programme} from ${classDetail.year} to the next year? All students in this class will automatically see the updated year.`,
                    [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Promote Year',
                        onPress: async () => {
                          const res = await api.promoteClassYear(classDetail.id);
                          if (!res.success) {
                            Alert.alert('Notice', res.error || 'Could not promote year.');
                            return;
                          }
                          await onRefresh();
                          Alert.alert('Year Updated', `Class is now in ${res.newYear}.`);
                        },
                      },
                    ]
                  );
                }}
              >
                <Text style={[styles.primaryBtnText, { color: '#ffffff' }]}>
                  Move Class to Next Year ({classDetail.year} → Next)
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {activeTab === 'members' && (
            <View style={styles.capsule}>
              <Text style={styles.capsuleTitle}>Class Roster & Unit Exclusions ({classDetail.members.length})</Text>
              <Text style={styles.helperText}>
                Tap a unit pill on any student to exclude or restore them for that unit (audited per §6.2).
              </Text>
              {classDetail.members.map((m) => (
                <View key={m.id} style={[styles.memberRow, { flexDirection: 'column', alignItems: 'stretch' }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{m.name}</Text>
                      <Text style={styles.itemSub}>
                        {m.regNo} · Joined {m.joinedAt}
                      </Text>
                    </View>
                    {m.userId !== user?.id && !m.name.includes('(Rep)') && (
                      <TouchableOpacity
                        onPress={() => handleRemoveMember(m.id, m.name)}
                        style={[styles.removeBtn, removingMemberId === m.id && { opacity: 0.5 }]}
                        disabled={!!removingMemberId}
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${m.name} from class`}
                      >
                        <Ionicons name="person-remove-outline" size={14} color="#f87171" />
                        <Text style={styles.removeBtnText}>{removingMemberId === m.id ? 'Removing…' : 'Remove'}</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                    {classDetail.units.map((u) => {
                      const excluded = m.excludedUnitIds.includes(u.id);
                      return (
                        <TouchableOpacity
                          key={u.id}
                          style={{
                            paddingHorizontal: 8,
                            paddingVertical: 4,
                            borderRadius: 999,
                            backgroundColor: excluded ? '#f8717120' : '#00ffd018',
                            borderWidth: 1,
                            borderColor: excluded ? '#f87171' : '#00ffd040',
                          }}
                          onPress={() => handleToggleExclusion(m.id, u.id)}
                        >
                          <Text
                            style={{
                              fontSize: 10,
                              fontWeight: '700',
                              color: excluded ? '#f87171' : '#00ffd0',
                            }}
                          >
                            {u.code} {excluded ? '(Excluded)' : '✓'}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              ))}
            </View>
          )}

          {activeTab === 'history' && (
            <View style={styles.capsule}>
              <Text style={styles.capsuleTitle}>Timetable Edit History</Text>
              <Text style={styles.helperText}>
                Append-only schedule & status audit trail (Spec §9).
              </Text>
              {history.map((h) => (
                <View key={h.id} style={styles.memberRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{h.unitCode} · {h.summary}</Text>
                    <Text style={styles.itemSub}>
                      {h.editor} · {new Date(h.timestamp).toLocaleString()}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          )}

          {activeTab === 'notices' && (
            <View style={styles.capsule}>
              <Text style={styles.capsuleTitle}>Post Class Announcement</Text>
              <TextInput
                style={styles.input}
                placeholder="Announcement Title"
                placeholderTextColor="#71717a"
                value={noticeTitle}
                onChangeText={setNoticeTitle}
              />
              <TextInput
                style={[styles.input, { minHeight: 80, textAlignVertical: 'top' }]}
                placeholder="Message to all class members (delivered to Alerts)..."
                placeholderTextColor="#71717a"
                multiline
                value={noticeBody}
                onChangeText={setNoticeBody}
              />
              <TouchableOpacity style={styles.primaryBtn} onPress={handlePostAnnouncement}>
                <Text style={styles.primaryBtnText}>Publish Notice</Text>
              </TouchableOpacity>
            </View>
          )}

          <View style={{ height: 40 }} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1f1f26',
  },
  repBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 2 },
  repBadgeText: { fontSize: 10, fontWeight: '700', color: '#00ffd0', letterSpacing: 0.8 },
  headerTitle: { fontSize: 18, fontWeight: '700', color: '#ffffff' },
  closeBtn: {
    padding: 8,
    backgroundColor: '#18181b',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  tabBar: { maxHeight: 52, borderBottomWidth: 1, borderBottomColor: '#1f1f26' },
  tabBarContent: { paddingHorizontal: 16, alignItems: 'center', gap: 8 },
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#18181b',
    borderWidth: 1,
    borderColor: '#23232a',
  },
  tabPillActive: { backgroundColor: '#00ffd020', borderColor: '#00ffd0' },
  tabPillText: { fontSize: 12, fontWeight: '600', color: '#9ca3af' },
  tabPillTextActive: { color: '#00ffd0' },
  body: { padding: 16 },
  capsule: {
    backgroundColor: '#0c0c0c',
    borderRadius: 20,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  capsuleTitle: { fontSize: 16, fontWeight: '700', color: '#ffffff', marginBottom: 6 },
  helperText: { fontSize: 12, color: '#9ca3af', marginBottom: 12, lineHeight: 17 },
  codeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#18181b',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#00ffd040',
    marginBottom: 12,
  },
  codeText: { fontSize: 22, fontWeight: '800', color: '#00ffd0', letterSpacing: 2 },
  codeActions: { flexDirection: 'row', gap: 10 },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#0c0c0c',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  smallBtnText: { fontSize: 12, fontWeight: '600', color: '#00ffd0' },
  infoGrid: { gap: 4 },
  infoLine: { fontSize: 13, color: '#d1d5db' },
  input: {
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
  primaryBtn: {
    backgroundColor: '#00ffd0',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtnText: { color: '#000000', fontSize: 14, fontWeight: '700' },
  fieldLabel: { fontSize: 12, fontWeight: '600', color: '#9ca3af', marginBottom: 6 },
  dayChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#18181b',
    borderWidth: 1,
    borderColor: '#23232a',
  },
  daysRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  selectChipActive: { backgroundColor: '#00ffd020', borderColor: '#00ffd0' },
  selectChipText: { fontSize: 12, fontWeight: '600', color: '#9ca3af' },
  selectChipTextActive: { color: '#00ffd0' },
  timeRow: { flexDirection: 'row' },
  itemTitle: { fontSize: 14, fontWeight: '600', color: '#ffffff' },
  itemSub: { fontSize: 12, color: '#9ca3af', marginTop: 2 },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#1f1f26',
  },
  removeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 7,
    backgroundColor: '#f8717118',
    borderWidth: 1,
    borderColor: '#f8717130',
    borderRadius: 9,
  },
  removeBtnText: { color: '#f87171', fontSize: 11, fontWeight: '700' },
});
