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
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useApi } from '../../../context/ApiContext';
import { useAuth } from '../../../context/AuthContext';
import LoadingIndicator from '../../../components/ui/LoadingIndicator';
import type {
  Assessment,
  Assignment,
  ClassUnit,
  LessonStatus,
} from '../../../services/apiClient';

type UnitTab = 'overview' | 'topics_notes' | 'assignments' | 'groups' | 'assessments';

const statusColor: Record<LessonStatus, string> = {
  online: '#60a5fa',
  physical: '#4ade80',
  no_class: '#f87171',
  not_confirmed: '#facc15',
};

const statusLabel: Record<LessonStatus, string> = {
  online: 'ONLINE',
  physical: 'PHYSICAL',
  no_class: 'NO CLASS',
  not_confirmed: 'NOT CONFIRMED',
};

const progressColors = {
  not_started: '#71717a',
  in_progress: '#fb923c',
  completed: '#4ade80',
};

const progressLabels = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  completed: 'Completed',
};

export default function StudentUnitWorkspace() {
  const { unitId, tab } = useLocalSearchParams<{ unitId: string; tab?: string }>();
  const router = useRouter();
  const api = useApi();
  const { user } = useAuth();

  const [activeTab, setActiveTab] = useState<UnitTab>(
    (tab as UnitTab) || 'overview'
  );
  const [workspace, setWorkspace] = useState<{
    unit: ClassUnit;
    className: string;
    university: string;
    assignments: Assignment[];
    assessments: Assessment[];
  } | null>(null);

  // Submission modal (multi-file + offline queue)
  const [submitTarget, setSubmitTarget] = useState<Assignment | null>(null);
  const [submissionNote, setSubmissionNote] = useState('');
  const [pickedFiles, setPickedFiles] = useState<Array<{ name: string; uri?: string }>>([]);

  // Collaborative Group Workspace
  const [groupDraft, setGroupDraft] = useState('');
  const [savingGroupDraft, setSavingGroupDraft] = useState(false);

  const load = useCallback(async () => {
    if (!unitId) return;
    const data = await api.fetchStudentUnitWorkspace(unitId);
    setWorkspace(data);
    if (data?.unit.groupWorkspace) {
      setGroupDraft(data.unit.groupWorkspace.sharedDraft);
    }
  }, [api, unitId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleToggleTopic = async (topicId: string) => {
    if (!unitId) return;
    await api.toggleTopicProgress(unitId, topicId);
    await load();
  };

  const handlePickSubmissionFiles = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/*', '*/*'],
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets) return;
      setPickedFiles((prev) => [
        ...prev,
        ...res.assets.map((a) => ({ name: a.name || 'attachment.pdf', uri: a.uri })),
      ]);
    } catch {
      Alert.alert('File Error', 'Could not pick files.');
    }
  };

  const handleSubmitWork = async () => {
    if (!submitTarget) return;
    try {
      await api.submitStudentAssignment(submitTarget.id, submissionNote, pickedFiles);
      setSubmitTarget(null);
      setSubmissionNote('');
      setPickedFiles([]);
      await load();
      Alert.alert('Submission Saved', 'Your work is saved on this device.');
    } catch (error) {
      Alert.alert('Submission Failed', error instanceof Error ? error.message : 'Could not save submission.');
    }
  };

  const handleSaveGroupDraft = async () => {
    if (!unitId) return;
    setSavingGroupDraft(true);
    try {
      await api.updateGroupWorkspaceDraft(unitId, groupDraft);
      await load();
      Alert.alert('Revision Saved', 'Your changes have been recorded in the group revision log.');
    } finally {
      setSavingGroupDraft(false);
    }
  };

  const handleAttachGroupFiles = async () => {
    if (!unitId) return;
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/*', '*/*'],
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets) return;
      await api.attachGroupWorkspaceFiles(
        unitId,
        res.assets.map((a) => ({ name: a.name || 'group_doc.pdf', uri: a.uri }))
      );
      await load();
      Alert.alert('Files Added', `${res.assets.length} file(s) added to the shared group workspace.`);
    } catch {
      Alert.alert('File Error', 'Could not attach files to group workspace.');
    }
  };

  const handleSubmitGroupWork = async () => {
    if (!unitId) return;
    Alert.alert(
      'Submit Final Group Work',
      'Submitting sends the shared document and attached files to your lecturer for the entire group. Continue?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Submit',
          onPress: async () => {
            const res = await api.submitGroupWorkspaceWork(unitId);
            if (!res.success) {
              Alert.alert('Cannot Submit', res.error || 'Submission failed.');
              return;
            }
            await load();
            Alert.alert('Group Work Submitted', 'Final group submission sent to your lecturer.');
          },
        },
      ]
    );
  };

  if (!workspace) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <LoadingIndicator />
      </SafeAreaView>
    );
  }

  const { unit, className, university, assignments, assessments } = workspace;

  return (
    <SafeAreaView style={styles.container}>
      <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={20} color="#ffffff" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.codeLabel}>
            {unit.code} · {university}
          </Text>
          <Text style={styles.title} numberOfLines={1}>
            {unit.title}
          </Text>
        </View>
      </View>

      {/* Scoped Tabs */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabBar}
        contentContainerStyle={styles.tabBarContent}
      >
        {(
          [
            { key: 'overview', label: 'Overview' },
            { key: 'topics_notes', label: 'Topics & Notes' },
            { key: 'assignments', label: 'Assignments' },
            { key: 'groups', label: 'Groups' },
            { key: 'assessments', label: 'Assessments' },
          ] as { key: UnitTab; label: string }[]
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
        {activeTab === 'overview' && (
          <>
            <View style={styles.capsule}>
              <Text style={styles.capsuleTitle}>Unit Overview</Text>
              <Text style={styles.desc}>{unit.description}</Text>
              <Text style={styles.metaLine}>Class: {className}</Text>
              <Text style={styles.metaLine}>
                Lecturer:{' '}
                {unit.lecturers.length > 0
                  ? unit.lecturers.join(', ')
                  : 'Pending acceptance'}
              </Text>
              <Text style={styles.metaLine}>Enrolled: {unit.enrolledCount} students</Text>
            </View>

            <View style={styles.capsule}>
              <Text style={styles.capsuleTitle}>Scheduled Lessons</Text>
              {unit.lessons.length === 0 ? (
                <Text style={styles.emptyText}>No lessons scheduled yet.</Text>
              ) : (
                unit.lessons.map((l) => (
                  <View key={l.id} style={styles.rowItem}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>
                        {l.day} · {l.startTime} – {l.endTime}
                      </Text>
                      <Text style={styles.itemSub}>{l.venue}</Text>
                      {l.statusNote && (
                        <Text style={styles.noteText}>{l.statusNote}</Text>
                      )}
                    </View>
                    <View
                      style={[
                        styles.statusTag,
                        { backgroundColor: statusColor[l.status] + '20' },
                      ]}
                    >
                      <Text style={[styles.statusText, { color: statusColor[l.status] }]}>
                        {statusLabel[l.status]}
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </View>

            <View style={styles.capsule}>
              <Text style={styles.capsuleTitle}>Unit Announcements</Text>
              {unit.unitAnnouncements.length === 0 ? (
                <Text style={styles.emptyText}>No unit announcements yet.</Text>
              ) : (
                unit.unitAnnouncements.map((a) => (
                  <View key={a.id} style={styles.rowItem}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{a.title}</Text>
                      <Text style={styles.itemSub}>{a.body}</Text>
                    </View>
                  </View>
                ))
              )}
            </View>
          </>
        )}

        {activeTab === 'topics_notes' && (
          <>
            <View style={styles.capsule}>
              <Text style={styles.capsuleTitle}>Topics & Study Progress</Text>
              <Text style={styles.helperText}>Tap any topic to update your private study progress.</Text>
              {unit.topics.length === 0 ? (
                <Text style={styles.emptyText}>No topics published yet.</Text>
              ) : (
                unit.topics.map((t) => (
                  <TouchableOpacity
                    key={t.id}
                    style={styles.rowItem}
                    onPress={() => handleToggleTopic(t.id)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{t.title}</Text>
                      <Text style={styles.itemSub}>{t.description}</Text>
                    </View>
                    <View
                      style={[
                        styles.statusTag,
                        { backgroundColor: progressColors[t.progress] + '20' },
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusText,
                          { color: progressColors[t.progress] },
                        ]}
                      >
                        {progressLabels[t.progress]}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))
              )}
            </View>

            <View style={styles.capsule}>
              <Text style={styles.capsuleTitle}>PDF Notes, Slides & Past Papers</Text>
              {unit.resources.length === 0 ? (
                <Text style={styles.emptyText}>No PDF notes uploaded by your lecturer yet.</Text>
              ) : (
                unit.resources.map((r) => (
                  <TouchableOpacity
                    key={r.id}
                    style={styles.rowItem}
                    activeOpacity={0.75}
                    onPress={() =>
                      Alert.alert(
                        r.fileName || r.title,
                        `Category: ${r.category}\nUploaded: ${r.uploadedAt}${r.fileSize ? `\nSize: ${r.fileSize}` : ''}`
                      )
                    }
                  >
                    <Ionicons name="document-text-outline" size={20} color="#00ffd0" style={{ marginRight: 10 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{r.fileName || r.title}</Text>
                      <Text style={styles.itemSub}>
                        {r.category} {r.fileSize ? `· ${r.fileSize}` : ''} · {r.uploadedAt}
                      </Text>
                    </View>
                    <Ionicons name="download-outline" size={16} color="#9ca3af" />
                  </TouchableOpacity>
                ))
              )}
            </View>
          </>
        )}

        {activeTab === 'assignments' && (
          <View style={styles.capsule}>
            <Text style={styles.capsuleTitle}>Unit Assignments</Text>
            {assignments.length === 0 ? (
              <Text style={styles.emptyText}>No assignments published yet.</Text>
            ) : (
              assignments.map((a) => (
                <View key={a.id} style={styles.rowItem}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{a.title}</Text>
                    <Text style={styles.itemSub}>
                      {a.type === 'group' ? 'Group Work' : 'Individual'} · Due{' '}
                      {new Date(a.dueDate).toLocaleDateString()}
                    </Text>
                    {a.instructions && (
                      <Text style={styles.itemSub}>{a.instructions}</Text>
                    )}
                    {a.submissionNote && (
                      <Text style={styles.noteText}>Note: {a.submissionNote}</Text>
                    )}
                    {a.submittedFiles && a.submittedFiles.length > 0 && (
                      <Text style={styles.noteText}>
                        Files: {a.submittedFiles.join(', ')}
                      </Text>
                    )}
                    {a.grade && (
                      <Text style={[styles.noteText, { color: '#4ade80' }]}>
                        Grade: {a.grade} {a.feedback ? `· ${a.feedback}` : ''}
                      </Text>
                    )}
                  </View>
                  {a.submitted ? (
                    <View style={[styles.statusTag, { backgroundColor: '#4ade8020' }]}>
                      <Text style={[styles.statusText, { color: '#4ade80' }]}>
                        SUBMITTED
                      </Text>
                    </View>
                  ) : (
                    <TouchableOpacity
                      style={styles.submitBtn}
                      onPress={() => setSubmitTarget(a)}
                    >
                      <Text style={styles.submitBtnText}>Submit</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ))
            )}
          </View>
        )}

        {activeTab === 'groups' && (
          <View style={styles.capsule}>
            <Text style={styles.capsuleTitle}>My Unit Group</Text>
            {!unit.myGroupName ? (
              <Text style={styles.emptyText}>No group allocated for this unit yet.</Text>
            ) : (
              <>
                <View style={styles.groupHeader}>
                  <Ionicons name="people" size={20} color="#00ffd0" />
                  <Text style={styles.groupName}>{unit.myGroupName}</Text>
                  {unit.groupWorkspace?.submitted && (
                    <View style={[styles.statusTag, { backgroundColor: '#4ade8020', marginLeft: 'auto' }]}>
                      <Text style={[styles.statusText, { color: '#4ade80' }]}>SUBMITTED</Text>
                    </View>
                  )}
                </View>

                {/* Document / Task Sent by Lecturer */}
                {unit.myGroupTask && (
                  <View style={styles.taskBox}>
                    <Text style={styles.taskLabel}>LECTURER TASK / DOCUMENT</Text>
                    <Text style={styles.taskText}>{unit.myGroupTask}</Text>
                  </View>
                )}

                {/* Students in the Group */}
                <Text style={[styles.helperText, { marginTop: 14 }]}>Group Members</Text>
                {(unit.myGroupMembers || []).map((m, i) => {
                  const isLeader = unit.myGroupMemberUserIds?.[i] === unit.myGroupLeaderUserId;
                  return (
                    <View key={i} style={styles.memberLine}>
                      <Ionicons
                        name={isLeader ? 'ribbon-outline' : 'person-circle-outline'}
                        size={18}
                        color={isLeader ? '#00ffd0' : '#818cf8'}
                      />
                      <Text style={styles.memberName}>{m}</Text>
                      {isLeader && (
                        <View style={[styles.statusTag, { backgroundColor: '#00ffd020' }]}>
                          <Text style={[styles.statusText, { color: '#00ffd0' }]}>LEADER</Text>
                        </View>
                      )}
                    </View>
                  );
                })}

                {/* Leader Submit Action */}
                <View style={{ marginTop: 16 }}>
                  {unit.groupWorkspace?.submitted ? (
                    <View
                      style={{
                        backgroundColor: '#4ade8018',
                        borderWidth: 1,
                        borderColor: '#4ade8040',
                        borderRadius: 12,
                        padding: 12,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <Ionicons name="checkmark-circle" size={18} color="#4ade80" />
                      <Text style={{ color: '#4ade80', fontSize: 12, fontWeight: '600', flex: 1 }}>
                        Submitted by {unit.groupWorkspace.submittedBy}
                      </Text>
                    </View>
                  ) : user?.id === unit.myGroupLeaderUserId ? (
                    <TouchableOpacity
                      style={[
                        styles.submitBtn,
                        { paddingVertical: 13, alignItems: 'center', borderRadius: 12 },
                      ]}
                      onPress={async () => {
                        await handleAttachGroupFiles();
                        await handleSubmitGroupWork();
                      }}
                    >
                      <Text style={[styles.submitBtnText, { fontSize: 14 }]}>
                        Attach & Submit Group Work (Leader)
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <Text style={[styles.helperText, { marginBottom: 0 }]}>
                      Group Leader ({unit.groupWorkspace?.leaderName || 'Assigned Leader'}) submits this group's work.
                    </Text>
                  )}
                </View>
              </>
            )}
          </View>
        )}

        {activeTab === 'assessments' && (
          <View style={styles.capsule}>
            <Text style={styles.capsuleTitle}>CATs & Exam</Text>
            {assessments.length === 0 ? (
              <Text style={styles.emptyText}>No assessment dates set yet.</Text>
            ) : (
              assessments.map((a) => (
                <View key={a.id} style={styles.rowItem}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{a.type}</Text>
                    <Text style={styles.itemSub}>
                      {a.date
                        ? `${new Date(a.date).toLocaleDateString()} · ${a.venue || 'Venue not set'}`
                        : 'Date not set yet'}
                    </Text>
                  </View>
                  <View style={[styles.statusTag, { backgroundColor: '#818cf820' }]}>
                    <Text style={[styles.statusText, { color: '#818cf8' }]}>
                      {a.status.replace('_', ' ').toUpperCase()}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </View>
        )}

        <View style={{ height: 88 }} />
      </ScrollView>

      {/* Submit Assignment Modal */}
      <Modal
        visible={!!submitTarget}
        transparent
        animationType="fade"
        onRequestClose={() => setSubmitTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Submit Assignment</Text>
            <Text style={styles.itemSub}>{submitTarget?.title}</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Typed answer or submission note..."
              placeholderTextColor="#71717a"
              multiline
              value={submissionNote}
              onChangeText={setSubmissionNote}
            />
            <TouchableOpacity
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                paddingVertical: 10,
                borderRadius: 10,
                backgroundColor: '#18181b',
                borderWidth: 1,
                borderColor: '#00ffd040',
                marginBottom: 8,
              }}
              onPress={handlePickSubmissionFiles}
            >
              <Ionicons name="document-attach-outline" size={16} color="#00ffd0" />
              <Text style={{ color: '#00ffd0', fontSize: 12, fontWeight: '600' }}>
                Attach Files ({pickedFiles.length} selected)
              </Text>
            </TouchableOpacity>
            {pickedFiles.map((f, i) => (
              <Text key={i} style={{ color: '#9ca3af', fontSize: 11, marginBottom: 4 }}>
                • {f.name}
              </Text>
            ))}
            <Text style={styles.helperText}>
              Submissions are stored locally on this device. Cloud sync is not configured.
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: '#18181b' }]}
                onPress={() => setSubmitTarget(null)}
              >
                <Text style={{ color: '#9ca3af', fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: '#00ffd0' }]}
                onPress={handleSubmitWork}
              >
                <Text style={{ color: '#000', fontWeight: '700' }}>Confirm Submit</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  loadingContainer: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  backBtn: {
    padding: 8,
    backgroundColor: '#18181b',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  codeLabel: { fontSize: 11, fontWeight: '700', color: '#00ffd0' },
  title: { fontSize: 18, fontWeight: '700', color: '#ffffff' },
  tabBar: { maxHeight: 48, borderBottomWidth: 1, borderBottomColor: '#1f1f26' },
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
  capsuleTitle: { fontSize: 16, fontWeight: '700', color: '#ffffff', marginBottom: 8 },
  desc: { fontSize: 13, color: '#d1d5db', lineHeight: 19, marginBottom: 10 },
  metaLine: { fontSize: 12, color: '#9ca3af', marginBottom: 3 },
  helperText: { fontSize: 12, color: '#9ca3af', marginBottom: 10 },
  emptyText: { fontSize: 13, color: '#71717a', paddingVertical: 8 },
  rowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: '#1f1f26',
  },
  itemTitle: { fontSize: 14, fontWeight: '600', color: '#ffffff' },
  itemSub: { fontSize: 12, color: '#9ca3af', marginTop: 2 },
  noteText: { fontSize: 11, color: '#00ffd0', marginTop: 3 },
  statusTag: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, marginLeft: 8 },
  statusText: { fontSize: 10, fontWeight: '700' },
  submitBtn: {
    backgroundColor: '#00ffd0',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  submitBtnText: { color: '#000', fontSize: 12, fontWeight: '700' },
  groupHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  groupName: { fontSize: 16, fontWeight: '700', color: '#00ffd0' },
  taskBox: {
    backgroundColor: '#18181b',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  taskLabel: { fontSize: 10, fontWeight: '700', color: '#818cf8', marginBottom: 4 },
  taskText: { fontSize: 13, color: '#e5e7eb', lineHeight: 18 },
  memberLine: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  memberName: { fontSize: 13, color: '#d1d5db' },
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
  modalTitle: { fontSize: 17, fontWeight: '700', color: '#ffffff', marginBottom: 4 },
  modalInput: {
    backgroundColor: '#18181b',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#23232a',
    padding: 12,
    color: '#fff',
    minHeight: 80,
    marginVertical: 14,
    textAlignVertical: 'top',
  },
  modalBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
});
