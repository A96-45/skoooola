import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Linking,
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
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useApi } from '../../../context/ApiContext';
import LoadingIndicator from '../../../components/ui/LoadingIndicator';
import type {
  Assessment,
  Assignment,
  LecturerUnitSummary,
  SubmissionRecord,
  UnitGroupSet,
  UnitResource,
} from '../../../services/apiClient';

type LecturerTab = 'topics_notes' | 'assignments' | 'groups' | 'assessments' | 'overview';
type RosterFilter = 'all' | 'submitted' | 'pending' | 'graded';

function countdownLabel(dueDate: string): { text: string; color: string } {
  if (!dueDate) return { text: 'No deadline', color: '#9ca3af' };
  const diff = new Date(dueDate).getTime() - Date.now();
  if (Number.isNaN(diff)) return { text: 'Deadline unavailable', color: '#9ca3af' };
  if (diff < 0) return { text: 'Closed', color: '#f87171' };
  const h = Math.floor(diff / 3600000);
  if (h < 24) return { text: `${h}h left`, color: '#f87171' };
  const d = Math.floor(h / 24);
  if (d <= 3) return { text: `${d}d left`, color: '#fb923c' };
  return { text: `${d}d left`, color: '#4ade80' };
}

export default function LecturerUnitWorkspace() {
  const { id, tab, flash } = useLocalSearchParams<{ id: string; tab?: string; flash?: string }>();
  const router = useRouter();
  const api = useApi();

  const [activeTab, setActiveTab] = useState<LecturerTab>(
    (tab as LecturerTab) || 'topics_notes'
  );
  const [highlightCapsule, setHighlightCapsule] = useState(flash === '1');
  const [unit, setUnit] = useState<LecturerUnitSummary | null>(null);
  const [groupSets, setGroupSets] = useState<UnitGroupSet[]>([]);
  const [uniCapsules, setUniCapsules] = useState<
    Array<{
      university: string;
      assignments: Array<{ assignment: Assignment; submissions: SubmissionRecord[] }>;
    }>
  >([]);
  const [roster, setRoster] = useState<
    Array<{ id: string; name: string; regNo: string; status: 'submitted' | 'graded' | 'pending' }>
  >([]);
  const [rosterFilter, setRosterFilter] = useState<RosterFilter>('all');

  // Topics & Notes
  const [resourceCategory, setResourceCategory] = useState<UnitResource['category']>('Notes');

  // Add Assignment Modal
  const [showAddAssignModal, setShowAddAssignModal] = useState(false);
  const [assignTitle, setAssignTitle] = useState('');
  const [assignInstructions, setAssignInstructions] = useState('');
  const [assignType, setAssignType] = useState<'individual' | 'group'>('individual');
  const [assignDays, setAssignDays] = useState('');
  const [groupSize, setGroupSize] = useState('');
  const [taskDocNames, setTaskDocNames] = useState<string[]>([]);

  // Review & In-App Document Reader Modal
  const [reviewTarget, setReviewTarget] = useState<SubmissionRecord | null>(null);
  const [showInAppReader, setShowInAppReader] = useState(false);
  const [markInput, setMarkInput] = useState('');
  const [feedbackInput, setFeedbackInput] = useState('');

  // Assessments
  const [assessType, setAssessType] = useState<Assessment['type']>('CAT 1');
  const [assessDays, setAssessDays] = useState('');
  const [assessVenue, setAssessVenue] = useState('');

  // Overview / Unit Notice
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');

  useEffect(() => {
    if (flash === '1') {
      setHighlightCapsule(true);
      const timer = setTimeout(() => setHighlightCapsule(false), 2500);
      return () => clearTimeout(timer);
    }
  }, [flash]);

  const load = useCallback(async () => {
    if (!id) return;
    const [data, sets, capsules, unitRoster] = await Promise.all([
      api.fetchLecturerUnitById(id),
      api.fetchUnitGroupSets(id),
      api.fetchUnitSubmissionsByUniversity(id),
      api.fetchUnitRosterForLecturer(id),
    ]);
    setUnit(data);
    setGroupSets(sets);
    setUniCapsules(capsules);
    setRoster(unitRoster);
  }, [api, id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  // Multiple PDF/file picker for Topics & Notes (auto-named)
  const handlePickAndSendPdf = async () => {
    if (!unit) return;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', '*/*'],
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets || result.assets.length === 0) return;

      for (const asset of result.assets) {
        const fileName = asset.name || 'Document';
        const sizeKb = asset.size ? `${Math.max(1, Math.round(asset.size / 1024))} KB` : undefined;
        await api.addLecturerPdfResource(unit.id, fileName, sizeKb, asset.uri, resourceCategory);
      }

      await load();
      Alert.alert(
        'Sent to Unit',
        `${result.assets.length} file(s) added to ${unit.code} and sent to ${unit.enrolledCount} students.`
      );
    } catch {
      Alert.alert('File Picker Error', 'Could not pick files. Please try again.');
    }
  };

  // Multiple PDF/file picker for Group Assignment task documents
  const handlePickTaskDoc = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', '*/*'],
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets || result.assets.length === 0) return;
      const names = result.assets.map((a) => a.name || 'Task document');
      setTaskDocNames((prev) => [...prev, ...names]);
    } catch {
      Alert.alert('File Picker Error', 'Could not pick task documents.');
    }
  };

  const handlePublishAssignment = async () => {
    if (!unit || !assignTitle.trim()) {
      Alert.alert('Missing Title', 'Please enter an assignment title.');
      return;
    }
    const daysUntilDue = Number(assignDays);
    if (!Number.isInteger(daysUntilDue) || daysUntilDue < 0) {
      Alert.alert('Invalid Deadline', 'Enter the actual number of days until the deadline.');
      return;
    }
    const parsedGroupSize = Number(groupSize);
    if (assignType === 'group' && (!Number.isInteger(parsedGroupSize) || parsedGroupSize < 2)) {
      Alert.alert('Invalid Group Size', 'Enter at least two students per group.');
      return;
    }
    try {
      await api.createAssignmentWithAutoGroups({
        unitId: unit.id,
        title: assignTitle,
        instructions: assignInstructions,
        type: assignType,
        daysUntilDue,
        groupSize: assignType === 'group' ? parsedGroupSize : undefined,
        taskDocNames: assignType === 'group' ? taskDocNames : undefined,
      });
    } catch (error) {
      Alert.alert('Could Not Publish', error instanceof Error ? error.message : 'Could not publish assignment.');
      return;
    }
    setShowAddAssignModal(false);
    setAssignTitle('');
    setAssignInstructions('');
    setAssignDays('');
    setGroupSize('');
    setTaskDocNames([]);
    await load();
    Alert.alert(
      'Assignment Published',
      assignType === 'group'
        ? `Students were automatically grouped into groups of ${groupSize} and task documents distributed randomly.`
        : 'Individual assignment sent to all enrolled students.'
    );
  };

  const handleOpenSubmission = async (s: SubmissionRecord) => {
    await api.markSubmissionOpened(s.id);
    setReviewTarget({ ...s, openedByLecturer: true });
    setShowInAppReader(false);
    setMarkInput(s.grade || '');
    setFeedbackInput(s.feedback || '');
    await load();
  };

  const handleOpenExternalApp = async (s: SubmissionRecord) => {
    if (s.fileUri) {
      const supported = await Linking.canOpenURL(s.fileUri);
      if (supported) {
        await Linking.openURL(s.fileUri);
        return;
      }
    }
    Alert.alert(
      'External App',
      s.documentName
        ? `Opening "${s.documentName}" requires a device-local file URI.`
        : 'This submission has no attached document.'
    );
  };

  const handleAwardMarks = async () => {
    if (!reviewTarget || !markInput.trim()) {
      Alert.alert('Enter Mark', 'Please enter a mark before awarding.');
      return;
    }
    await api.gradeAndReleaseSubmission(
      reviewTarget.id,
      markInput,
      feedbackInput,
      reviewTarget.isGroup ? 'shared' : 'individual'
    );
    setReviewTarget(null);
    setMarkInput('');
    setFeedbackInput('');
    await load();
    Alert.alert(
      'Marks Awarded',
      reviewTarget.isGroup
        ? `Group mark awarded and sent individually to all ${reviewTarget.membersSnapshot?.length || ''} group members.`
        : 'Mark and feedback released to student.'
    );
  };

  const handleSaveAssessment = async () => {
    if (!unit) return;
    const daysFromNow = Number(assessDays);
    if (!Number.isInteger(daysFromNow) || daysFromNow < 0) {
      Alert.alert('Invalid Date', 'Enter the actual number of days until the assessment.');
      return;
    }
    await api.upsertLecturerAssessment(unit.id, assessType, daysFromNow, assessVenue);
    await load();
    Alert.alert('Assessment Saved', `${assessType} was saved locally for enrolled students.`);
  };

  const handlePostAnnouncement = async () => {
    if (!unit || !noticeTitle.trim() || !noticeBody.trim()) return;
    await api.addLecturerUnitAnnouncement(unit.id, noticeTitle, noticeBody);
    setNoticeTitle('');
    setNoticeBody('');
    await load();
    Alert.alert('Published', 'Unit announcement sent to enrolled students.');
  };

  if (!unit) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <LoadingIndicator />
      </SafeAreaView>
    );
  }

  const nextLesson = unit.lessons[0];
  const filteredRoster =
    rosterFilter === 'all' ? roster : roster.filter((r) => r.status === rosterFilter);

  return (
    <SafeAreaView style={styles.container}>
      <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={20} color="#ffffff" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.codeLabel}>
            {unit.code} · {unit.university}
          </Text>
          <Text style={styles.title} numberOfLines={1}>
            {unit.title}
          </Text>
        </View>
      </View>

      {/* Horizontal Top Slider Tabs */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabBar}
        contentContainerStyle={styles.tabBarContent}
      >
        {(
          [
            { key: 'topics_notes', label: 'Topics & Notes' },
            { key: 'assignments', label: 'Assignments' },
            { key: 'groups', label: 'Groups' },
            { key: 'assessments', label: 'Assessments' },
            { key: 'overview', label: 'Overview & Roster' },
          ] as { key: LecturerTab; label: string }[]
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
        {/* ── Tab 1 (Default): Topics & Notes (Multi-PDF Auto-Named) ── */}
        {activeTab === 'topics_notes' && (
          <View style={styles.capsule}>
            <Text style={styles.capsuleTitle}>
              Topics & Notes ({unit.resources.length})
            </Text>
            <Text style={styles.helperText}>
              Select one or more PDF files. Files keep their original filenames and are sent immediately to all students in {unit.code}.
            </Text>

            <View style={styles.catRow}>
              {(['Notes', 'Slides', 'Past Paper'] as UnitResource['category'][]).map((c) => (
                <TouchableOpacity
                  key={c}
                  style={[styles.catChip, resourceCategory === c && styles.catChipActive]}
                  onPress={() => setResourceCategory(c)}
                >
                  <Text
                    style={[
                      styles.catChipText,
                      resourceCategory === c && styles.catChipTextActive,
                    ]}
                  >
                    {c}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity style={styles.primaryBtn} onPress={handlePickAndSendPdf}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="document-attach-outline" size={18} color="#000" />
                <Text style={styles.primaryBtnText}>Pick & Send PDF File(s)</Text>
              </View>
            </TouchableOpacity>

            <View style={{ marginTop: 14 }}>
              {unit.resources.length === 0 ? (
                <Text style={styles.emptyText}>No PDF notes uploaded yet.</Text>
              ) : (
                unit.resources.map((r) => (
                  <View key={r.id} style={styles.rowItem}>
                    <Ionicons
                      name="document-text-outline"
                      size={20}
                      color="#00ffd0"
                      style={{ marginRight: 10 }}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{r.fileName || r.title}</Text>
                      <Text style={styles.itemSub}>
                        {r.category} {r.fileSize ? `· ${r.fileSize}` : ''} · {r.uploadedAt}
                      </Text>
                    </View>
                    <View style={styles.sentBadge}>
                      <Text style={styles.sentBadgeText}>SENT</Text>
                    </View>
                  </View>
                ))
              )}
            </View>
          </View>
        )}

        {/* ── Tab 2: Assignments (Add button + University Submission Capsules + Read/Graded States) ── */}
        {activeTab === 'assignments' && (
          <>
            <View style={styles.sectionHeaderRow}>
              <View>
                <Text style={styles.sectionHeading}>Assignments & Submissions</Text>
                <Text style={styles.sectionSub}>Grouped by university</Text>
              </View>
              <TouchableOpacity
                style={styles.addBtn}
                onPress={() => setShowAddAssignModal(true)}
              >
                <Ionicons name="add" size={16} color="#000" />
                <Text style={styles.addBtnText}>Add Assignment</Text>
              </TouchableOpacity>
            </View>

            {uniCapsules.length === 0 ? (
              <View style={styles.capsule}>
                <Text style={styles.emptyText}>No assignments published yet. Tap + Add Assignment above.</Text>
              </View>
            ) : (
              uniCapsules.map((uniGroup) =>
                uniGroup.assignments.map(({ assignment, submissions }) => {
                  const cd = countdownLabel(assignment.dueDate);
                  return (
                    <View
                      key={assignment.id}
                      style={[
                        styles.capsule,
                        highlightCapsule && styles.capsuleFlashed,
                      ]}
                    >
                      <View style={styles.uniTopRow}>
                        <View style={styles.uniPill}>
                          <Ionicons name="school-outline" size={12} color="#818cf8" />
                          <Text style={styles.uniPillText}>{uniGroup.university}</Text>
                        </View>
                        <View
                          style={[
                            styles.countdownPill,
                            { backgroundColor: cd.color + '20', borderColor: cd.color + '50' },
                          ]}
                        >
                          <Ionicons name="time-outline" size={12} color={cd.color} />
                          <Text style={[styles.countdownText, { color: cd.color }]}>
                            {cd.text}
                          </Text>
                        </View>
                      </View>

                      <Text style={styles.capsuleTitle}>{assignment.title}</Text>
                      {assignment.instructions && (
                        <Text style={styles.instructionsText} numberOfLines={2}>
                          {assignment.instructions}
                        </Text>
                      )}

                      <View style={[styles.rowItem, { borderBottomWidth: 0, paddingBottom: 4 }]}>
                        <Text style={styles.itemSub}>
                          {assignment.type.toUpperCase()} · {submissions.length} submission(s)
                        </Text>
                      </View>

                      {submissions.length === 0 ? (
                        <Text style={styles.emptyText}>Awaiting student submissions...</Text>
                      ) : (
                        submissions.map((s) => {
                          const stateBadge = s.released
                            ? { label: `Graded · ${s.grade}`, color: '#4ade80' }
                            : s.openedByLecturer
                            ? { label: 'Opened · Grade', color: '#00ffd0' }
                            : { label: 'Received', color: '#9ca3af' };

                          return (
                            <TouchableOpacity
                              key={s.id}
                              style={[
                                styles.submissionRow,
                                s.openedByLecturer && !s.released && { borderColor: '#00ffd050' },
                              ]}
                              activeOpacity={0.75}
                              onPress={() => handleOpenSubmission(s)}
                            >
                              <Ionicons
                                name="document-text-outline"
                                size={18}
                                color={stateBadge.color}
                                style={{ marginRight: 10 }}
                              />
                              <View style={{ flex: 1 }}>
                                <Text style={styles.itemTitle}>{s.studentOrGroupName}</Text>
                                <Text style={styles.itemSub}>
                                  {s.documentName || s.contentNote}
                                </Text>
                              </View>
                              <View
                                style={[
                                  styles.gradeBadge,
                                  { backgroundColor: stateBadge.color + '20' },
                                ]}
                              >
                                <Text
                                  style={{
                                    fontSize: 10,
                                    fontWeight: '700',
                                    color: stateBadge.color,
                                  }}
                                >
                                  {stateBadge.label}
                                </Text>
                              </View>
                            </TouchableOpacity>
                          );
                        })
                      )}
                    </View>
                  );
                })
              )
            )}
          </>
        )}

        {/* ── Tab 3: Groups (Monitoring & Whole-Group Grading, No Discussion) ── */}
        {activeTab === 'groups' && (
          <View style={styles.capsule}>
            <Text style={styles.capsuleTitle}>Group Monitoring</Text>
            <Text style={styles.helperText}>
              Groups are formed automatically when you create a Group Assignment. Monitor submissions and award a single group mark (distributed to each student).
            </Text>

            {groupSets.length === 0 ? (
              <Text style={styles.emptyText}>
                No group sets yet. Create a Group Assignment in the Assignments tab to auto-form groups.
              </Text>
            ) : (
              groupSets.map((gs) => (
                <View key={gs.id} style={styles.groupSetBox}>
                  <View style={styles.rowTop}>
                    <Text style={styles.itemTitle}>{gs.name}</Text>
                    <Text style={{ fontSize: 10, fontWeight: '700', color: '#4ade80' }}>
                      {gs.groups.length} GROUPS
                    </Text>
                  </View>

                  {gs.groups.map((g) => {
                    const sub = uniCapsules
                      .flatMap((u) => u.assignments.flatMap((x) => x.submissions))
                      .find((s) => s.studentOrGroupName === g.name && s.isGroup);

                    return (
                      <View key={g.id} style={styles.groupMonitorRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.itemTitle}>{g.name}</Text>
                          <Text style={styles.itemSub}>Members: {g.members.join(', ')}</Text>
                          {g.task && <Text style={styles.taskPreview}>Task: {g.task}</Text>}
                        </View>
                        {sub ? (
                          <TouchableOpacity
                            style={styles.awardBtn}
                            onPress={() => handleOpenSubmission(sub)}
                          >
                            <Text style={styles.awardBtnText}>
                              {sub.released
                                ? `Graded (${sub.grade})`
                                : sub.openedByLecturer
                                ? 'Opened · Award'
                                : 'Review & Award'}
                            </Text>
                          </TouchableOpacity>
                        ) : (
                          <View style={styles.pendingPill}>
                            <Text style={styles.pendingPillText}>Pending</Text>
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>
              ))
            )}
          </View>
        )}

        {/* ── Tab 4: Assessments ── */}
        {activeTab === 'assessments' && (
          <View style={styles.capsule}>
            <Text style={styles.capsuleTitle}>CATs & Exam</Text>
            {unit.assessments.map((a) => (
              <View key={a.id} style={styles.rowItem}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemTitle}>{a.type}</Text>
                  <Text style={styles.itemSub}>
                    {a.date
                      ? `${new Date(a.date).toLocaleDateString()} · ${a.venue || 'Venue not set'}`
                      : 'Date not set yet'}
                  </Text>
                </View>
                <Text style={styles.statusPillText}>{a.status.toUpperCase()}</Text>
              </View>
            ))}

            <View style={styles.inlineForm}>
              <Text style={styles.subHeading}>Schedule / Update Assessment</Text>
              <View style={styles.catRow}>
                {(['CAT 1', 'CAT 2', 'Exam'] as Assessment['type'][]).map((t) => (
                  <TouchableOpacity
                    key={t}
                    style={[styles.catChip, assessType === t && styles.catChipActive]}
                    onPress={() => setAssessType(t)}
                  >
                    <Text
                      style={[styles.catChipText, assessType === t && styles.catChipTextActive]}
                    >
                      {t}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TextInput
                style={styles.input}
                placeholder="Days from today (e.g. 7)"
                placeholderTextColor="#71717a"
                keyboardType="numeric"
                value={assessDays}
                onChangeText={setAssessDays}
              />
              <TextInput
                style={styles.input}
                placeholder="Assessment venue"
                placeholderTextColor="#71717a"
                value={assessVenue}
                onChangeText={setAssessVenue}
              />
              <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveAssessment}>
                <Text style={styles.primaryBtnText}>Publish Assessment Date</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ── Tab 5: Overview, Roster Filter & Unit Notices ── */}
        {activeTab === 'overview' && (
          <>
            {nextLesson && (
              <TouchableOpacity
                style={styles.capsule}
                activeOpacity={0.78}
                onPress={() =>
                  router.push(
                    `/lecturer/confirm-class?unitId=${unit.id}&lessonId=${nextLesson.id}` as any
                  )
                }
              >
                <View style={styles.rowTop}>
                  <Text style={styles.capsuleTitle}>
                    Next Lesson: {nextLesson.day} · {nextLesson.startTime}–{nextLesson.endTime}
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color="#00ffd0" />
                </View>
                <Text style={styles.itemSub}>
                  Status: {nextLesson.status.replace('_', ' ').toUpperCase()} · {nextLesson.venue}
                </Text>
                <Text style={styles.confirmHint}>Tap to confirm Online / Physical / No class</Text>
              </TouchableOpacity>
            )}

            <View style={styles.capsule}>
              <Text style={styles.capsuleTitle}>Unit Roster ({roster.length})</Text>
              <View style={styles.catRow}>
                {(['all', 'submitted', 'pending', 'graded'] as RosterFilter[]).map((f) => (
                  <TouchableOpacity
                    key={f}
                    style={[styles.catChip, rosterFilter === f && styles.catChipActive]}
                    onPress={() => setRosterFilter(f)}
                  >
                    <Text
                      style={[
                        styles.catChipText,
                        rosterFilter === f && styles.catChipTextActive,
                      ]}
                    >
                      {f.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {filteredRoster.map((m) => (
                <View key={m.id} style={styles.rowItem}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{m.name}</Text>
                    <Text style={styles.itemSub}>{m.regNo}</Text>
                  </View>
                  <Text
                    style={{
                      fontSize: 10,
                      fontWeight: '700',
                      color:
                        m.status === 'graded'
                          ? '#4ade80'
                          : m.status === 'submitted'
                          ? '#00ffd0'
                          : '#9ca3af',
                    }}
                  >
                    {m.status.toUpperCase()}
                  </Text>
                </View>
              ))}

              <View style={styles.inlineForm}>
                <Text style={styles.subHeading}>Send Unit Announcement</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Announcement title"
                  placeholderTextColor="#71717a"
                  value={noticeTitle}
                  onChangeText={setNoticeTitle}
                />
                <TextInput
                  style={[styles.input, { minHeight: 70, textAlignVertical: 'top' }]}
                  placeholder="Message to enrolled students..."
                  placeholderTextColor="#71717a"
                  multiline
                  value={noticeBody}
                  onChangeText={setNoticeBody}
                />
                <TouchableOpacity style={styles.primaryBtn} onPress={handlePostAnnouncement}>
                  <Text style={styles.primaryBtnText}>Send Unit Notice</Text>
                </TouchableOpacity>
              </View>
            </View>
          </>
        )}

        <View style={{ height: 88 }} />
      </ScrollView>

      {/* ── Modal: Add Assignment (Individual = no size; Group = size + multi-PDF) ── */}
      <Modal
        visible={showAddAssignModal}
        animationType="slide"
        transparent
        onRequestClose={() => setShowAddAssignModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>New Assignment</Text>
              <TouchableOpacity onPress={() => setShowAddAssignModal(false)}>
                <Ionicons name="close" size={22} color="#9ca3af" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <TextInput
                style={styles.input}
                placeholder="Assignment Title"
                placeholderTextColor="#71717a"
                value={assignTitle}
                onChangeText={setAssignTitle}
              />
              <TextInput
                style={[styles.input, { minHeight: 72, textAlignVertical: 'top' }]}
                placeholder="Instructions for students..."
                placeholderTextColor="#71717a"
                multiline
                value={assignInstructions}
                onChangeText={setAssignInstructions}
              />

              <Text style={styles.subHeading}>Assignment Type</Text>
              <View style={styles.catRow}>
                {(['individual', 'group'] as const).map((t) => (
                  <TouchableOpacity
                    key={t}
                    style={[styles.catChip, assignType === t && styles.catChipActive]}
                    onPress={() => setAssignType(t)}
                  >
                    <Text
                      style={[styles.catChipText, assignType === t && styles.catChipTextActive]}
                    >
                      {t === 'individual' ? 'Individual (All Enrolled)' : 'Group (Auto-Distribute)'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <TextInput
                style={styles.input}
                placeholder="Deadline in days (e.g. 5)"
                placeholderTextColor="#71717a"
                keyboardType="numeric"
                value={assignDays}
                onChangeText={setAssignDays}
              />

              {assignType === 'group' && (
                <View style={styles.groupAutoBox}>
                  <Text style={styles.subHeading}>Auto-Grouping & Task Distribution</Text>
                  <Text style={styles.helperText}>
                    Enter students per group and pick all task PDFs. Skola randomly groups students and distributes tasks automatically.
                  </Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Students per group (e.g. 5)"
                    placeholderTextColor="#71717a"
                    keyboardType="numeric"
                    value={groupSize}
                    onChangeText={setGroupSize}
                  />
                  <TouchableOpacity style={styles.pickDocBtn} onPress={handlePickTaskDoc}>
                    <Ionicons name="document-attach-outline" size={16} color="#00ffd0" />
                    <Text style={styles.pickDocText}>
                      Add Task PDF(s) ({taskDocNames.length} added)
                    </Text>
                  </TouchableOpacity>
                  {taskDocNames.map((doc, idx) => (
                    <Text key={idx} style={styles.taskPreview}>
                      • {doc}
                    </Text>
                  ))}
                </View>
              )}

              <TouchableOpacity style={styles.primaryBtn} onPress={handlePublishAssignment}>
                <Text style={styles.primaryBtnText}>Publish Assignment</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ── Modal: In-App Document Reader + Award Marks ── */}
      <Modal
        visible={!!reviewTarget}
        animationType="fade"
        transparent
        onRequestClose={() => setReviewTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {reviewTarget?.studentOrGroupName}
              </Text>
              <TouchableOpacity onPress={() => setReviewTarget(null)}>
                <Ionicons name="close" size={22} color="#9ca3af" />
              </TouchableOpacity>
            </View>
            <Text style={styles.uniPillText}>{reviewTarget?.university}</Text>
            <Text style={styles.itemSub}>{reviewTarget?.assignmentTitle}</Text>
            {reviewTarget?.membersSnapshot && (
              <Text style={[styles.itemSub, { marginTop: 4 }]}>
                Group members (mark sent to each): {reviewTarget.membersSnapshot.join(', ')}
              </Text>
            )}

            <View style={styles.docPreviewBox}>
              <Ionicons name="document-text-outline" size={22} color="#00ffd0" />
              <View style={{ flex: 1 }}>
                <Text style={styles.itemTitle}>
                  {reviewTarget?.documentName || 'Submitted Document'}
                </Text>
                <Text style={styles.itemSub}>{reviewTarget?.contentNote}</Text>
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
              <TouchableOpacity
                style={[styles.pickDocBtn, { flex: 1, marginBottom: 0 }]}
                onPress={() => setShowInAppReader((v) => !v)}
              >
                <Ionicons name="book-outline" size={15} color="#00ffd0" />
                <Text style={styles.pickDocText}>
                  {showInAppReader ? 'Hide Reader' : 'Read In-App'}
                </Text>
              </TouchableOpacity>
              {reviewTarget?.fileUri && (
                <TouchableOpacity
                  style={[styles.pickDocBtn, { flex: 1, marginBottom: 0, borderColor: '#818cf840' }]}
                  onPress={() => handleOpenExternalApp(reviewTarget)}
                >
                  <Ionicons name="open-outline" size={15} color="#818cf8" />
                  <Text style={[styles.pickDocText, { color: '#818cf8' }]}>
                    Open With App
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {showInAppReader && reviewTarget && (
              <ScrollView style={styles.inAppReaderBox}>
                <Text style={styles.readerHeader}>
                  {reviewTarget.documentName || 'Attached file'}
                </Text>
                <Text style={styles.readerBody}>
                  Submitted by: {reviewTarget.studentOrGroupName}{'\n'}
                  Timestamp: {new Date(reviewTarget.submittedAt).toLocaleString()}{'\n\n'}
                  {reviewTarget.contentNote}{'\n\n'}
                  File references are stored locally. PDF rendering is not available in local-only mode.
                </Text>
              </ScrollView>
            )}

            <TextInput
              style={styles.input}
              placeholder="Award Mark (e.g. 88% or 18/20)"
              placeholderTextColor="#71717a"
              value={markInput}
              onChangeText={setMarkInput}
            />
            <TextInput
              style={[styles.input, { minHeight: 64, textAlignVertical: 'top' }]}
              placeholder="Feedback..."
              placeholderTextColor="#71717a"
              multiline
              value={feedbackInput}
              onChangeText={setFeedbackInput}
            />
            <TouchableOpacity style={styles.primaryBtn} onPress={handleAwardMarks}>
              <Text style={styles.primaryBtnText}>
                {reviewTarget?.isGroup ? 'Award Group & Send to Students' : 'Award & Release Mark'}
              </Text>
            </TouchableOpacity>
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
  capsuleFlashed: {
    borderColor: '#00ffd0',
    borderWidth: 1.5,
  },
  capsuleTitle: { fontSize: 16, fontWeight: '700', color: '#ffffff', marginBottom: 4 },
  helperText: { fontSize: 12, color: '#9ca3af', marginBottom: 12, lineHeight: 17 },
  subHeading: { fontSize: 13, fontWeight: '700', color: '#d1d5db', marginBottom: 8 },
  emptyText: { fontSize: 13, color: '#71717a', paddingVertical: 6 },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  sectionHeading: { fontSize: 17, fontWeight: '700', color: '#ffffff' },
  sectionSub: { fontSize: 12, color: '#9ca3af', marginTop: 1 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#00ffd0',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
  },
  addBtnText: { fontSize: 12, fontWeight: '700', color: '#000' },
  uniTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  uniPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#818cf818',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  uniPillText: { fontSize: 11, fontWeight: '700', color: '#818cf8' },
  countdownPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  countdownText: { fontSize: 11, fontWeight: '700' },
  instructionsText: { fontSize: 12, color: '#d1d5db', marginBottom: 6, lineHeight: 17 },
  submissionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#18181b',
    borderRadius: 12,
    padding: 12,
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  gradeBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  rowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#1f1f26',
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  itemTitle: { fontSize: 14, fontWeight: '600', color: '#ffffff' },
  itemSub: { fontSize: 12, color: '#9ca3af', marginTop: 2 },
  sentBadge: {
    backgroundColor: '#00ffd018',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  sentBadgeText: { fontSize: 10, fontWeight: '700', color: '#00ffd0' },
  taskPreview: { fontSize: 11, color: '#818cf8', marginTop: 3 },
  confirmHint: { fontSize: 12, color: '#00ffd0', marginTop: 6, fontWeight: '600' },
  statusPillText: { fontSize: 10, fontWeight: '700', color: '#818cf8' },
  groupSetBox: {
    backgroundColor: '#18181b',
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  groupMonitorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#23232a',
    marginTop: 6,
    gap: 8,
  },
  awardBtn: {
    backgroundColor: '#00ffd020',
    borderWidth: 1,
    borderColor: '#00ffd0',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  awardBtnText: { fontSize: 11, fontWeight: '700', color: '#00ffd0' },
  pendingPill: {
    backgroundColor: '#23232a',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  pendingPillText: { fontSize: 11, color: '#9ca3af', fontWeight: '600' },
  inlineForm: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#1f1f26',
  },
  input: {
    backgroundColor: '#18181b',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#23232a',
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: '#ffffff',
    fontSize: 13,
    marginBottom: 10,
  },
  catRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 12 },
  catChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#18181b',
    borderWidth: 1,
    borderColor: '#23232a',
  },
  catChipActive: { backgroundColor: '#00ffd020', borderColor: '#00ffd0' },
  catChipText: { fontSize: 11, fontWeight: '600', color: '#9ca3af' },
  catChipTextActive: { color: '#00ffd0' },
  primaryBtn: {
    backgroundColor: '#00ffd0',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#000000', fontSize: 13, fontWeight: '700' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#0c0c0c',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: '#23232a',
    maxHeight: '88%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#ffffff' },
  groupAutoBox: {
    backgroundColor: '#18181b',
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  pickDocBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#0c0c0c',
    borderWidth: 1,
    borderColor: '#00ffd040',
    marginBottom: 6,
  },
  pickDocText: { fontSize: 12, fontWeight: '600', color: '#00ffd0' },
  docPreviewBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#18181b',
    borderRadius: 12,
    padding: 12,
    marginVertical: 10,
    borderWidth: 1,
    borderColor: '#23232a',
  },
  inAppReaderBox: {
    backgroundColor: '#18181b',
    borderRadius: 12,
    padding: 12,
    maxHeight: 140,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#00ffd030',
  },
  readerHeader: { fontSize: 13, fontWeight: '700', color: '#00ffd0', marginBottom: 6 },
  readerBody: { fontSize: 12, color: '#d1d5db', lineHeight: 18 },
});
