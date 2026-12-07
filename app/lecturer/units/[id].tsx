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
import { supabase } from '../../../services/supabaseClient';
import { openExternalDocument } from '../../../services/openExternalDocument';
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
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [checkingWorkspace, setCheckingWorkspace] = useState(true);

  // Topics & Notes
  const [resourceCategory, setResourceCategory] = useState<UnitResource['category']>('Notes');
  const [resourceUploadProgress, setResourceUploadProgress] = useState<string | null>(null);
  const [openingResourceId, setOpeningResourceId] = useState<string | null>(null);

  // Add Assignment Modal
  const [showAddAssignModal, setShowAddAssignModal] = useState(false);
  const [assignTitle, setAssignTitle] = useState('');
  const [assignInstructions, setAssignInstructions] = useState('');
  const [assignType, setAssignType] = useState<'individual' | 'group'>('individual');
  const [assignDays, setAssignDays] = useState('');
  const [assignMaxAttempts, setAssignMaxAttempts] = useState('1');
  const [lateGraceHours, setLateGraceHours] = useState('0');
  const [groupSize, setGroupSize] = useState('');
  const [taskDocs, setTaskDocs] = useState<Array<{
    name: string; uri: string; mimeType?: string | null; size?: number;
  }>>([]);

  // Grade submission modal
  const [reviewTarget, setReviewTarget] = useState<SubmissionRecord | null>(null);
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

  const applyWorkspace = useCallback(
    (data: Awaited<ReturnType<typeof api.fetchLecturerUnitWorkspace>>) => {
      if (!data) return;
      setUnit(data.unit);
      setGroupSets(data.groupSets);
      setUniCapsules(data.uniCapsules);
      setRoster(data.roster);
    },
    []
  );

  const load = useCallback(
    async (isActive: () => boolean = () => true) => {
      if (!id) return;
      setCheckingWorkspace(true);
      setWorkspaceError(null);
      try {
        // Read the synchronized SQLite workspace only after checking current server access.
        const workspace = await api.fetchLecturerUnitWorkspace(id);
        if (workspace && isActive()) {
          applyWorkspace(workspace);
          setWorkspaceError(null);
        } else if (isActive()) {
          setUnit(null);
          setGroupSets([]);
          setUniCapsules([]);
          setRoster([]);
          setWorkspaceError('This unit is unavailable or you no longer have access.');
        }
      } catch {
        if (isActive()) {
          setUnit(null);
          setGroupSets([]);
          setUniCapsules([]);
          setRoster([]);
          setWorkspaceError('Could not load this unit. Check your connection and try again.');
        }
      } finally {
        if (isActive()) setCheckingWorkspace(false);
      }
    },
    [api, applyWorkspace, id]
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void load(() => active);
      return () => {
        active = false;
      };
    }, [load])
  );

  useEffect(() => {
    if (!id) return;
    const channel = supabase.channel(`unit-submissions-${id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'class_unit_submissions',
        filter: `class_unit_id=eq.${id}`,
      }, () => { void load(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [id, load]);

  // Multiple PDF/file picker for Topics & Notes (auto-named)
  const handlePickAndSendPdf = async () => {
    if (!unit) return;
    let uploaded = 0;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          'application/pdf',
          'application/msword',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/vnd.ms-powerpoint',
          'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          'image/jpeg',
          'image/png',
        ],
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets || result.assets.length === 0) return;

      for (const [index, asset] of result.assets.entries()) {
        const fileName = asset.name || 'Document';
        setResourceUploadProgress(`Uploading ${index + 1} of ${result.assets.length}: ${fileName}`);
        await api.addLecturerPdfResource(
          unit.id,
          fileName,
          asset.uri,
          resourceCategory,
          asset.mimeType,
          asset.size,
        );
        uploaded += 1;
      }

      await load();
      Alert.alert(
        'Resources Uploaded',
        `${uploaded} file(s) are now available in ${unit.code}.`
      );
    } catch (error) {
      Alert.alert(
        'Upload Incomplete',
        `${uploaded > 0 ? `${uploaded} file(s) uploaded successfully. ` : ''}${
          error instanceof Error ? error.message : 'Could not upload the selected document.'
        }`,
      );
    } finally {
      setResourceUploadProgress(null);
    }
  };

  const handleOpenUnitResource = async (resource: UnitResource) => {
    setOpeningResourceId(resource.id);
    try {
      const url = resource.storagePath
        ? await api.createUnitResourceSignedUrl(resource.id)
        : resource.fileUri;
      if (!url) throw new Error('This resource is not available in private storage yet.');
      await Linking.openURL(url);
    } catch (error) {
      Alert.alert(
        'Could Not Open Resource',
        error instanceof Error ? error.message : 'Check your connection and try again.',
      );
    } finally {
      setOpeningResourceId(null);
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
      const docs = result.assets.map((asset) => ({
        name: asset.name || 'Task document',
        uri: asset.uri,
        mimeType: asset.mimeType,
        size: asset.size,
      }));
      setTaskDocs((previous) => [...previous, ...docs]);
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
    const maxAttempts = Number(assignMaxAttempts);
    if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10) {
      Alert.alert('Invalid Attempts', 'Choose between one and ten allowed attempts.');
      return;
    }
    const parsedLateGrace = Number(lateGraceHours);
    if (!Number.isInteger(parsedLateGrace) || parsedLateGrace < 0 || parsedLateGrace > 168) {
      Alert.alert('Invalid Late Window', 'Enter zero to 168 hours after the deadline.');
      return;
    }
    let syncedToStudents = true;
    try {
      const uploadedTaskDocs = await Promise.all(taskDocs.map(async (doc) => ({
        name: doc.name,
        uri: await api.addLecturerPdfResource(
          unit.id, doc.name, doc.uri, 'Notes', doc.mimeType, doc.size,
        ),
      })));
      syncedToStudents = await api.createAssignmentWithAutoGroups({
        unitId: unit.id,
        title: assignTitle,
        instructions: assignInstructions,
        type: assignType,
        daysUntilDue,
        maxAttempts,
        lateGraceHours: parsedLateGrace,
        groupSize: assignType === 'group' ? parsedGroupSize : undefined,
        taskDocs: uploadedTaskDocs,
      });
    } catch (error) {
      Alert.alert('Could Not Publish', error instanceof Error ? error.message : 'Could not publish assignment.');
      return;
    }
    setShowAddAssignModal(false);
    setAssignTitle('');
    setAssignInstructions('');
    setAssignDays('');
    setAssignMaxAttempts('1');
    setLateGraceHours('0');
    setGroupSize('');
    setTaskDocs([]);
    await load();
    Alert.alert(
      syncedToStudents ? 'Assignment Published' : 'Saved for Sync',
      !syncedToStudents
        ? 'The assignment is saved on this device and will sync to students when the connection is available.'
        : assignType === 'group'
          ? `Students were automatically grouped into groups of ${groupSize}. Attached documents are available with the assignment.`
          : 'The individual assignment and attached documents are available to enrolled students.'
    );
  };

  const handleOpenSubmission = (s: SubmissionRecord) => {
    setReviewTarget(s);
    setMarkInput(s.grade || '');
    setFeedbackInput(s.feedback || '');
  };

  const handleOpenExternalApp = async (s: SubmissionRecord) => {
    if (s.fileUri) {
      try {
        const url = s.fileUri.startsWith('submission://')
          ? await api.createSubmissionSignedUrl(s.fileUri.slice('submission://'.length))
          : s.fileUri;
        await openExternalDocument(url);
        return;
      } catch (error) {
        Alert.alert('Could Not Open Document', error instanceof Error ? error.message : 'This document could not be opened.');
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

  if (!unit || checkingWorkspace) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        {workspaceError ? (
          <>
            <Text style={styles.emptyText}>{workspaceError}</Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => void load()}>
              <Text style={styles.primaryBtnText}>Retry</Text>
            </TouchableOpacity>
          </>
        ) : (
          <LoadingIndicator />
        )}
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
          <View style={{ marginBottom: 20 }}>
            <Text style={styles.resourceHeading}>
              Topics & Notes ({unit.resources.length})
            </Text>
            <Text style={styles.helperText}>
              Select PDF, Word, PowerPoint, JPG, or PNG files up to 20 MB. Students enrolled in {unit.code} can open uploaded resources.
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

            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={handlePickAndSendPdf}
              disabled={!!resourceUploadProgress}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="document-attach-outline" size={18} color="#000" />
                <Text style={styles.primaryBtnText}>
                  {resourceUploadProgress || 'Upload Learning Materials'}
                </Text>
              </View>
            </TouchableOpacity>

            <View style={{ marginTop: 14 }}>
              {unit.resources.length === 0 ? (
                <Text style={styles.emptyText}>No PDF notes uploaded yet.</Text>
              ) : (
                unit.resources.map((r) => (
                  <TouchableOpacity
                    key={r.id}
                    style={styles.rowItem}
                    onPress={() => void handleOpenUnitResource(r)}
                    disabled={openingResourceId === r.id}
                    activeOpacity={0.75}
                  >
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
                    <Ionicons
                      name={openingResourceId === r.id ? 'hourglass-outline' : 'download-outline'}
                      size={17}
                      color="#9ca3af"
                    />
                  </TouchableOpacity>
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
                <Text style={styles.sectionHeading}>Assignments</Text>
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
              <View style={styles.assignmentBlock}>
                <Text style={styles.emptyText}>No assignments published yet. Tap + Add Assignment above.</Text>
              </View>
            ) : (
              uniCapsules.map((uniGroup) =>
                uniGroup.assignments.map(({ assignment, submissions }) => {
                  const cd = countdownLabel(assignment.dueDate);
                  return (
                    <View
                      key={assignment.id}
                      style={styles.assignmentBlock}
                    >
                      <View style={styles.uniTopRow}>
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
                        <Text style={styles.instructionsText} numberOfLines={1}>
                          {assignment.instructions}
                        </Text>
                      )}
                      {(assignment.taskDocs || []).map((document, index) => (
                        <View
                          key={`${document.uri || document.name}-${index}`}
                          style={styles.taskDocumentRow}
                        >
                          <Ionicons name="document-text-outline" size={17} color="#9ca3af" />
                          <Text style={styles.itemTitle} numberOfLines={1}>{document.name}</Text>
                        </View>
                      ))}

                      <Text style={styles.submissionCount}>
                        {assignment.type === 'group' ? 'Group' : 'Individual'} · {submissions.length} {submissions.length === 1 ? 'submission' : 'submissions'}
                      </Text>

                      {submissions.length === 0 ? (
                        <Text style={styles.emptyText}>No submissions yet</Text>
                      ) : (
                        submissions.map((s) => {
                          return (
                            <View key={s.id} style={styles.submissionDocumentRow}>
                              <TouchableOpacity
                                style={styles.submissionFileButton}
                                activeOpacity={s.fileUri ? 0.72 : 1}
                                disabled={!s.fileUri}
                                onPress={() => void handleOpenExternalApp(s)}
                                accessibilityRole={s.fileUri ? 'button' : undefined}
                                accessibilityLabel={s.documentName ? `Open ${s.documentName}` : 'Submission document'}
                              >
                                <View style={styles.submissionFileDetails}>
                                  <Text style={styles.itemTitle} numberOfLines={1}>
                                    {s.studentOrGroupName}
                                  </Text>
                                  <Text style={styles.itemSub} numberOfLines={1}>
                                    Attempt {s.attemptNumber || 1} · {s.documentName || (s.contentNote ? 'Written submission' : 'Submitted document')} · {new Date(s.submittedAt).toLocaleDateString()}
                                  </Text>
                                  {s.offlineDelivery && (
                                    <Text style={[styles.itemSub, { color: '#facc15' }]}>Received offline · check submission timing</Text>
                                  )}
                                  {s.lateSubmission && (
                                    <Text style={[styles.itemSub, { color: '#fca5a5' }]}>Received after the deadline</Text>
                                  )}
                                  {s.released && (
                                    <Text style={styles.submissionGradedText}>Graded · {s.grade || 'Released'}</Text>
                                  )}
                                </View>
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={styles.gradeActionButton}
                                activeOpacity={0.75}
                                onPress={() => handleOpenSubmission(s)}
                                accessibilityRole="button"
                                accessibilityLabel={s.released ? `Update grade for ${s.studentOrGroupName}` : `Grade ${s.studentOrGroupName}`}
                              >
                                <Ionicons
                                  name={s.released ? 'create-outline' : 'clipboard-outline'}
                                  size={15}
                                  color="#00d6b2"
                                />
                                <Text style={styles.gradeActionButtonText}>{s.released ? 'Edit grade' : 'Grade'}</Text>
                              </TouchableOpacity>
                            </View>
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
            <Text style={styles.capsuleTitle}>Groups</Text>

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
                                : 'Grade'}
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
              <TextInput
                style={styles.input}
                placeholder="Maximum attempts (default 1)"
                placeholderTextColor="#71717a"
                keyboardType="number-pad"
                value={assignMaxAttempts}
                onChangeText={setAssignMaxAttempts}
              />
              <TextInput
                style={styles.input}
                placeholder="Late grace hours (0 = no late work)"
                placeholderTextColor="#71717a"
                keyboardType="number-pad"
                value={lateGraceHours}
                onChangeText={setLateGraceHours}
              />
              <Text style={styles.helperText}>
                Each attempt is saved separately. The deadline applies to every attempt.
              </Text>

              <View style={styles.groupAutoBox}>
                <Text style={styles.subHeading}>
                  {assignType === 'group' ? 'Assignment documents' : 'Documents for students'}
                </Text>
                <TouchableOpacity style={styles.pickDocBtn} onPress={handlePickTaskDoc}>
                  <Ionicons name="document-attach-outline" size={16} color="#00ffd0" />
                  <Text style={styles.pickDocText}>Add documents ({taskDocs.length})</Text>
                </TouchableOpacity>
                {taskDocs.map((doc, idx) => (
                  <View key={`${doc.name}-${idx}`} style={styles.taskDocumentRow}>
                    <Ionicons name="document-text-outline" size={19} color="#e76f51" />
                    <Text style={styles.taskPreview} numberOfLines={1}>{doc.name}</Text>
                    <TouchableOpacity onPress={() => setTaskDocs((list) => list.filter((_, i) => i !== idx))}>
                      <Ionicons name="close-circle-outline" size={18} color="#9ca3af" />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>

              {assignType === 'group' && (
                <View style={styles.groupAutoBox}>
                  <Text style={styles.subHeading}>Auto-Grouping & Task Distribution</Text>
                  <Text style={styles.helperText}>
                    Skola randomly groups enrolled students and assigns the uploaded documents to this assignment.
                  </Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Students per group (e.g. 5)"
                    placeholderTextColor="#71717a"
                    keyboardType="numeric"
                    value={groupSize}
                    onChangeText={setGroupSize}
                  />

                </View>
              )}

              <TouchableOpacity style={styles.primaryBtn} onPress={handlePublishAssignment}>
                <Text style={styles.primaryBtnText}>Publish Assignment</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Grading */}
      <Modal
        visible={!!reviewTarget}
        animationType="fade"
        transparent
        onRequestClose={() => setReviewTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={styles.modalTitle}>Grade submission</Text>
                <Text style={styles.itemSub} numberOfLines={1}>
                  {reviewTarget?.studentOrGroupName} · {reviewTarget?.assignmentTitle}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setReviewTarget(null)}>
                <Ionicons name="close" size={22} color="#9ca3af" />
              </TouchableOpacity>
            </View>

            {!!reviewTarget?.gradeHistory?.length && (
              <View style={{ maxHeight: 128, marginBottom: 12 }}>
                <Text style={styles.subHeading}>Grade history</Text>
                <ScrollView nestedScrollEnabled>
                  {reviewTarget.gradeHistory.map((entry) => (
                    <Text key={entry.version} style={styles.itemSub}>
                      v{entry.version} · {entry.grade} · {new Date(entry.releasedAt).toLocaleString()}
                      {entry.feedback ? `\n${entry.feedback}` : ''}
                    </Text>
                  ))}
                </ScrollView>
              </View>
            )}

            <TextInput
              style={styles.input}
              placeholder="Mark (e.g. 88% or 18/20)"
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
              <Text style={styles.primaryBtnText}>Send grade</Text>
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
  resourceHeading: { fontSize: 17, fontWeight: '700', color: '#ffffff', marginBottom: 8 },
  emptyText: { fontSize: 13, color: '#71717a', paddingVertical: 6 },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionHeading: { fontSize: 17, fontWeight: '700', color: '#ffffff' },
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
    justifyContent: 'flex-end',
    alignItems: 'center',
    marginBottom: 8,
  },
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
  instructionsText: { fontSize: 12, color: '#a1a1aa', marginBottom: 5, lineHeight: 16 },
  submissionCount: { fontSize: 11, color: '#9ca3af', marginTop: 4, marginBottom: 3 },
  submissionDocumentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#303036',
  },
  submissionFileButton: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center' },
  submissionFileDetails: { flex: 1, minWidth: 0, justifyContent: 'center' },
  submissionGradedText: { color: '#4ade80', fontSize: 10, fontWeight: '600', marginTop: 3 },
  gradeActionButton: {
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 7,
    marginLeft: 8,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#00d6b240',
    backgroundColor: '#00d6b210',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gradeActionButtonText: { color: '#00d6b2', fontSize: 11, fontWeight: '700' },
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
  taskPreview: { fontSize: 11, color: '#818cf8', marginTop: 3 },
  assignmentBlock: {
    paddingVertical: 10, marginBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#303036',
  },
  taskDocumentRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 },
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
});
