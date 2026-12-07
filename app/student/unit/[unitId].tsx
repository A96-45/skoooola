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
import { supabase } from '../../../services/supabaseClient';
import LoadingIndicator from '../../../components/ui/LoadingIndicator';
import { openExternalDocument } from '../../../services/openExternalDocument';
import { flushOutboxToSupabase } from '../../../services/sync/SupabaseSyncService';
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
  online: 'CONFIRMED · ONLINE',
  physical: 'CONFIRMED · PHYSICAL',
  no_class: 'CONFIRMED · NO CLASS',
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
  const [loadError, setLoadError] = useState<string | null>(null);
  const [openingResourceId, setOpeningResourceId] = useState<string | null>(null);

  // Submission modal (multi-file + offline queue)
  const [submitTarget, setSubmitTarget] = useState<Assignment | null>(null);
  const [submissionNote, setSubmissionNote] = useState('');
  const [pickedFiles, setPickedFiles] = useState<Array<{ name: string; uri?: string }>>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submissionOutcome, setSubmissionOutcome] = useState<'submitted' | 'pending' | null>(null);
  const [submissionError, setSubmissionError] = useState<string | null>(null);

  // Collaborative Group Workspace
  const [groupDraft, setGroupDraft] = useState('');
  const [savingGroupDraft, setSavingGroupDraft] = useState(false);

  const applyWorkspace = useCallback((data: typeof workspace) => {
    setWorkspace(data);
    if (data?.unit.groupWorkspace) {
      setGroupDraft(data.unit.groupWorkspace.sharedDraft);
    }
  }, []);

  const load = useCallback(async (isActive: () => boolean = () => true) => {
    if (!unitId) return;
    setLoadError(null);
    try {
      const cached = await api.fetchCachedStudentUnitWorkspace(unitId);
      if (cached && isActive()) applyWorkspace(cached);
    } catch (error) {
      if (isActive()) {
        setLoadError(error instanceof Error ? error.message : 'Could not load saved unit data.');
      }
    }
    try {
      const latest = await api.fetchStudentUnitWorkspace(unitId);
      if (isActive()) {
        applyWorkspace(latest);
        setLoadError(null);
      }
    } catch (error) {
      if (isActive()) {
        setLoadError(error instanceof Error ? error.message : 'Could not refresh this unit.');
      }
    }
  }, [api, applyWorkspace, unitId]);

  useEffect(() => {
    let active = true;
    void load(() => active);
    return () => {
      active = false;
    };
  }, [load]);

  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase
      .channel(`student-unit-notifications-${user.id}-${unitId}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'user_notifications',
        filter: `recipient_user_id=eq.${user.id}`,
      }, () => {
        void (async () => {
          await api.fetchAlerts();
          await api.fetchMyClassDetails().catch(() => []);
          await load();
        })();
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [api, load, unitId, user?.id]);

  const handleToggleTopic = async (topicId: string) => {
    if (!unitId) return;
    await api.toggleTopicProgress(unitId, topicId);
    await load();
  };

  const handleOpenResource = async (resource: ClassUnit['resources'][number]) => {
    setOpeningResourceId(resource.id);
    try {
      let localUri = resource.localUri;
      if (!localUri && resource.storagePath && user?.id) {
        const cache = await import('../../../services/UnitResourceCache');
        await cache.syncStudentUnitResourceDownloads(user.id);
        localUri = (await cache.getCachedStudentResourceUri(user.id, resource.id)) || undefined;
      }
      if (localUri) {
        await openExternalDocument(localUri, resource.mimeType);
      } else {
        const url = resource.storagePath
          ? await api.createUnitResourceSignedUrl(resource.id)
          : resource.fileUri;
        if (!url) throw new Error('This document is not available in private storage yet.');
        await openExternalDocument(url, resource.mimeType);
      }
    } catch (error) {
      Alert.alert(
        'Could Not Open Resource',
        error instanceof Error ? error.message : 'Check your connection and try again.',
      );
    } finally {
      setOpeningResourceId(null);
    }
  };

  const handleOpenAssignmentDocument = async (document: { name: string; uri?: string }) => {
    const currentUnit = workspace?.unit;
    if (!currentUnit) return;
    try {
      if (!document.uri) throw new Error('This assignment has no attached document.');
      if (/^(file|content|https?):\/\//i.test(document.uri)) {
        await openExternalDocument(document.uri);
        return;
      }
      const cachedResource = currentUnit.resources.find((resource) => resource.id === document.uri);
      if (cachedResource && user?.id) {
        let localUri = cachedResource.localUri;
        if (!localUri) {
          const cache = await import('../../../services/UnitResourceCache');
          await cache.syncStudentUnitResourceDownloads(user.id);
          localUri = (await cache.getCachedStudentResourceUri(user.id, cachedResource.id)) || undefined;
        }
        if (localUri) {
          await openExternalDocument(localUri, cachedResource.mimeType);
          return;
        }
      }
      if (cachedResource) {
        const url = await api.createUnitResourceSignedUrl(cachedResource.id);
        await openExternalDocument(url, cachedResource.mimeType);
        return;
      }
      const url = await api.createUnitResourceSignedUrl(document.uri);
      await openExternalDocument(url, cachedResource?.mimeType);
    } catch (error) {
      Alert.alert('Could Not Open Assignment File', error instanceof Error ? error.message : 'Check your connection and try again.');
    }
  };

  const handleOpenOwnSubmissionFile = async (file: { path?: string; localUri?: string }) => {
    try {
      const uri = file.path ? await api.createSubmissionSignedUrl(file.path) : file.localUri;
      if (!uri) throw new Error('This file is not available yet.');
      await openExternalDocument(uri);
    } catch (error) {
      Alert.alert('Could Not Open Submission', error instanceof Error ? error.message : 'Check your connection and try again.');
    }
  };

  const handlePickSubmissionFiles = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/*', '*/*'],
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets) return;
      const available = Math.max(0, 5 - pickedFiles.length);
      const added = res.assets.slice(0, available).map((a) => ({ name: a.name || 'Attachment', uri: a.uri }));
      if (res.assets.length > available) Alert.alert('File limit', 'You can attach up to five files per attempt.');
      setPickedFiles((prev) => [...prev, ...added]);
    } catch {
      Alert.alert('File Error', 'Could not pick files.');
    }
  };

  const handleSubmitWork = async () => {
    if (!submitTarget || submitting) return;
    setSubmitting(true);
    setSubmissionError(null);
    try {
      const status = await api.submitStudentAssignment(submitTarget.id, submissionNote, pickedFiles);
      setSubmissionOutcome(status);
      await load();
    } catch (error) {
      setSubmissionError(error instanceof Error ? error.message : 'Could not save submission.');
    } finally {
      setSubmitting(false);
    }
  };

  const closeSubmissionModal = () => {
    setSubmitTarget(null);
    setSubmissionNote('');
    setPickedFiles([]);
    setSubmissionOutcome(null);
    setSubmissionError(null);
  };

  const retrySubmissionSync = async () => {
    await flushOutboxToSupabase();
    await load();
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
        {loadError ? (
          <View style={{ alignItems: 'center', gap: 12, padding: 24 }}>
            <Text style={{ color: '#fca5a5', textAlign: 'center' }}>{loadError}</Text>
            <TouchableOpacity onPress={() => void load()}>
              <Text style={{ color: '#00ffd0', fontWeight: '700' }}>Try again</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <LoadingIndicator />
        )}
      </SafeAreaView>
    );
  }

  const { unit, university, assignments, assessments } = workspace;

  return (
    <SafeAreaView style={styles.container}>
      {loadError && (
        <Text style={{ color: '#fca5a5', paddingHorizontal: 16, paddingTop: 8 }}>
          Showing saved information. {loadError}
        </Text>
      )}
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

            <View style={styles.resourceSection}>
              <Text style={styles.resourceHeading}>Learning Materials</Text>
              {unit.resources.length === 0 ? (
                <Text style={styles.emptyText}>No learning materials uploaded by your lecturer yet.</Text>
              ) : (
                unit.resources.map((r) => (
                  <TouchableOpacity
                    key={r.id}
                    style={styles.resourceRow}
                    activeOpacity={0.75}
                    onPress={() => void handleOpenResource(r)}
                    disabled={openingResourceId === r.id}
                  >
                    <View style={styles.resourceIcon}>
                      <Ionicons name="document-text-outline" size={21} color="#e76f51" />
                      <Text style={styles.resourceExtension}>
                        {(r.fileName || r.title).split('.').pop()?.toUpperCase() || 'FILE'}
                      </Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.itemTitle}>{r.fileName || r.title}</Text>
                      <Text style={styles.itemSub}>
                        {r.category} {r.fileSize ? `· ${r.fileSize}` : ''} · {r.uploadedAt}
                      </Text>
                    </View>
                    <Text style={styles.resourceAvailability}>
                      {openingResourceId === r.id ? 'Preparing document…' : r.localUri ? 'Available offline' : 'Downloads when connected'}
                    </Text>
                    <Ionicons
                      name={openingResourceId === r.id ? 'hourglass-outline' : 'open-outline'}
                      size={16}
                      color="#9ca3af"
                    />
                  </TouchableOpacity>
                ))
              )}
            </View>
          </>
        )}

        {activeTab === 'assignments' && (
          <View style={styles.resourceSection}>
            <Text style={styles.resourceHeading}>Assignments</Text>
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
                    <Text style={styles.helperText}>
                      Up to {a.maxAttempts || 1} {(a.maxAttempts || 1) === 1 ? 'attempt' : 'attempts'}
                      {a.lastSubmittedAt ? ` · Latest received ${new Date(a.lastSubmittedAt).toLocaleString()}` : ''}
                    </Text>
                    {a.lateCutoffAt && a.lateCutoffAt !== a.dueDate ? (
                      <Text style={styles.helperText}>Late work accepted until {new Date(a.lateCutoffAt).toLocaleString()}</Text>
                    ) : null}
                    {a.instructions && (
                      <Text style={styles.itemSub}>{a.instructions}</Text>
                    )}
                    {(a.taskDocs || []).map((document, index) => (
                      <TouchableOpacity
                        key={`${document.uri || document.name}-${index}`}
                        style={styles.assignmentDocumentRow}
                        onPress={() => void handleOpenAssignmentDocument(document)}
                      >
                        <View style={styles.resourceIcon}>
                          <Ionicons name="document-text-outline" size={20} color="#e76f51" />
                          <Text style={styles.resourceExtension}>FILE</Text>
                        </View>
                        <Text style={[styles.itemTitle, { flex: 1 }]} numberOfLines={1}>{document.name}</Text>
                        <Ionicons name="open-outline" size={16} color="#9ca3af" />
                      </TouchableOpacity>
                    ))}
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
                  {a.submissionStatus === 'failed' ? (
                    <TouchableOpacity onPress={() => void retrySubmissionSync()} accessibilityRole="button">
                      <Text style={[styles.statusText, { color: '#fca5a5' }]}>RETRY SYNC</Text>
                    </TouchableOpacity>
                  ) : a.submissionStatus === 'pending' ? (
                    <View style={[styles.statusTag, { backgroundColor: '#facc1520' }]}>
                      <Text style={[styles.statusText, { color: '#facc15' }]}>SYNC PENDING</Text>
                    </View>
                  ) : a.submitted && (a.attemptsUsed || 0) >= (a.maxAttempts || 1) ? (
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
                      <Text style={styles.submitBtnText}>{a.attemptsUsed ? 'Resubmit' : 'Submit'}</Text>
                    </TouchableOpacity>
                  )}
                  {a.attemptsUsed ? (
                    <Text style={styles.helperText}>
                      Attempt {a.attemptsUsed} of {a.maxAttempts || 1}
                    </Text>
                  ) : null}
                  {a.submissionSyncError ? (
                    <Text style={[styles.helperText, { color: '#fca5a5' }]}>{a.submissionSyncError}</Text>
                  ) : null}
                    {(a.attemptHistory || []).map((attempt) => (
                      <View key={attempt.id} style={{ marginTop: 6 }}>
                        <Text style={styles.helperText}>
                          Attempt {attempt.attemptNumber} · {attempt.pending ? 'Waiting to sync' : new Date(attempt.submittedAt).toLocaleString()}
                          {attempt.late ? ' · Late' : ''}
                        </Text>
                        {attempt.grade ? (
                          <Text style={[styles.helperText, { color: '#4ade80' }]}>
                            Grade: {attempt.grade}{attempt.feedback ? ` · ${attempt.feedback}` : ''}
                          </Text>
                        ) : null}
                        {attempt.files.map((file, index) => (
                          <TouchableOpacity key={`${attempt.id}-${index}`} onPress={() => void handleOpenOwnSubmissionFile(file)}>
                            <Text style={[styles.helperText, { color: '#00ffd0' }]}>{file.name} · Open</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    ))}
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
        onRequestClose={closeSubmissionModal}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            {submissionOutcome ? (
              <>
                <View style={{ alignItems: 'center', paddingVertical: 12 }}>
                  <Ionicons
                    name={submissionOutcome === 'submitted' ? 'checkmark-circle' : 'cloud-upload-outline'}
                    size={42}
                    color={submissionOutcome === 'submitted' ? '#4ade80' : '#facc15'}
                  />
                  <Text style={[styles.modalTitle, { textAlign: 'center', marginTop: 12 }]}>
                    {submissionOutcome === 'submitted' ? 'Submission received' : 'Saved, waiting to sync'}
                  </Text>
                  <Text style={[styles.helperText, { textAlign: 'center', lineHeight: 20 }]}>
                    {submissionOutcome === 'submitted'
                      ? 'Your lecturer can now review your work. You can find your submission in this assignment.'
                      : 'Your work is safe on this device. Skoola will send it when your connection is back; this assignment will show Sync pending.'}
                  </Text>
                </View>
                <TouchableOpacity
                  style={[styles.modalBtn, { backgroundColor: '#00ffd0', width: '100%', marginTop: 8 }]}
                  onPress={closeSubmissionModal}
                >
                  <Text style={{ color: '#000', fontWeight: '700' }}>Done</Text>
                </TouchableOpacity>
              </>
            ) : <>
            <Text style={styles.modalTitle}>Submit Assignment</Text>
            <Text style={styles.itemSub}>{submitTarget?.title}</Text>
            <Text style={styles.helperText}>
              Attempt {(submitTarget?.attemptsUsed || 0) + 1} of {submitTarget?.maxAttempts || 1} · due {submitTarget?.dueDate ? new Date(submitTarget.dueDate).toLocaleString() : 'date not set'}
              {submitTarget?.lateCutoffAt && submitTarget.lateCutoffAt !== submitTarget.dueDate
                ? ` · late work until ${new Date(submitTarget.lateCutoffAt).toLocaleString()}`
                : ''}
            </Text>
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
              <View key={`${f.uri}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 5 }}>
                <Text style={{ color: '#9ca3af', fontSize: 11, flex: 1 }} numberOfLines={1}>{f.name}</Text>
                <TouchableOpacity onPress={() => setPickedFiles((prev) => prev.filter((_, index) => index !== i))}>
                  <Ionicons name="close-circle-outline" size={18} color="#9ca3af" />
                </TouchableOpacity>
              </View>
            ))}
            {submissionError ? (
              <Text style={{ color: '#fca5a5', fontSize: 12, marginBottom: 8 }}>{submissionError}</Text>
            ) : null}
            <Text style={styles.helperText}>
              Your submission is saved on this device first, then sent securely when you’re online.
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: '#18181b' }]}
                onPress={closeSubmissionModal}
                disabled={submitting}
              >
                <Text style={{ color: '#9ca3af', fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: '#00ffd0' }]}
                onPress={handleSubmitWork}
                disabled={submitting || (!submissionNote.trim() && pickedFiles.length === 0)}
              >
                <Text style={{ color: '#000', fontWeight: '700' }}>{submitting ? 'Saving…' : 'Confirm Submit'}</Text>
              </TouchableOpacity>
            </View>
            </>}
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
  resourceSection: { marginBottom: 20 },
  resourceHeading: { fontSize: 17, fontWeight: '700', color: '#ffffff', marginBottom: 6 },
  resourceRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#303036',
  },
  resourceIcon: {
    width: 42, height: 48, borderRadius: 5, backgroundColor: '#f5f3f0',
    alignItems: 'center', justifyContent: 'center',
  },
  resourceExtension: { fontSize: 7, fontWeight: '800', color: '#5a514d', marginTop: 1 },
  resourceAvailability: { fontSize: 10, color: '#70c9a2', marginTop: 3 },
  assignmentDocumentRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#303036',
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
