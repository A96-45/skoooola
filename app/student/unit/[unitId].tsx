import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  DeviceEventEmitter,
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
import * as Crypto from 'expo-crypto';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useApi } from '../../../context/ApiContext';
import { useAuth } from '../../../context/AuthContext';
import { supabase } from '../../../services/supabaseClient';
import LoadingIndicator from '../../../components/ui/LoadingIndicator';
import { openExternalDocument } from '../../../services/openExternalDocument';
import { flushOutboxToSupabase } from '../../../services/sync/SupabaseSyncService';
import { removeLocalSubmissionFiles } from '../../../services/repositories/AssignmentRepository';
import { IS_DEV_TESTING } from '../../../config/env';
import type {
  Assessment,
  Assignment,
  ClassUnit,
  LessonStatus,
} from '../../../services/apiClient';

type UnitTab = 'overview' | 'topics_notes' | 'assignments' | 'groups' | 'assessments';

function getDocumentIcon(name: string): keyof typeof Ionicons.glyphMap {
  const extension = name.split('.').pop()?.toLowerCase();
  if (extension === 'pdf') return 'document-text';
  if (['doc', 'docx', 'rtf'].includes(extension || '')) return 'document';
  if (['ppt', 'pptx'].includes(extension || '')) return 'easel';
  if (['xls', 'xlsx', 'csv'].includes(extension || '')) return 'grid';
  return 'document-attach';
}

function getDocumentColor(name: string): string {
  const extension = name.split('.').pop()?.toLowerCase();
  if (extension === 'pdf') return '#f87171';
  if (['doc', 'docx', 'rtf'].includes(extension || '')) return '#60a5fa';
  if (['ppt', 'pptx'].includes(extension || '')) return '#fb923c';
  if (['xls', 'xlsx', 'csv'].includes(extension || '')) return '#4ade80';
  return '#00cdb0';
}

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

function wrapLongTokens(value: string): string {
  return value.replace(/\S{25,}/gu, (token) => {
    const characters = Array.from(token);
    const parts: string[] = [];
    for (let index = 0; index < characters.length; index += 24) {
      parts.push(characters.slice(index, index + 24).join(''));
    }
    return parts.join('\u200B');
  });
}

function fileKind(name: string): string {
  const extension = name.split('.').pop()?.trim();
  return extension && extension !== name ? extension.slice(0, 5).toUpperCase() : 'DOC';
}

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
  const [submissionOutcome, setSubmissionOutcome] = useState<'submitted' | 'pending' | 'failed' | null>(null);
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const [retryingSubmission, setRetryingSubmission] = useState(false);
  const [expandedAttemptHistory, setExpandedAttemptHistory] = useState<string | null>(null);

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
    const subscription = DeviceEventEmitter.addListener('skoola:outbox-sync-complete', () => {
      void (async () => {
        await load();
        if (submissionOutcome === 'pending' || submissionOutcome === 'failed') {
          const refreshed = unitId ? await api.fetchCachedStudentUnitWorkspace(unitId).catch(() => null) : null;
          if (refreshed?.assignments.some((assignment) => assignment.id === submitTarget?.id && assignment.submissionStatus === 'submitted')) {
            setSubmissionOutcome('submitted');
          }
        }
      })();
    });
    return () => subscription.remove();
  }, [api, load, submissionOutcome, submitTarget?.id, unitId]);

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
        localUri = (await cache.ensureStudentUnitResourceCached(user.id, resource.id)) || undefined;
      }
      if (localUri) {
        await openExternalDocument(localUri, resource.mimeType, resource.title);
      } else {
        const url = resource.storagePath
          ? await api.createUnitResourceSignedUrl(resource.id)
          : resource.fileUri;
        if (!url) throw new Error('This document is not available in private storage yet.');
        await openExternalDocument(url, resource.mimeType, resource.title);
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
      if (IS_DEV_TESTING && /^(file|content):\/\//i.test(document.uri)) {
        await openExternalDocument(document.uri, undefined, document.name);
        return;
      }
      const cachedResource = currentUnit.resources.find((resource) => resource.id === document.uri);
      if (cachedResource && user?.id) {
        let localUri = cachedResource.localUri;
        if (!localUri) {
          const cache = await import('../../../services/UnitResourceCache');
          localUri = (await cache.ensureStudentUnitResourceCached(user.id, cachedResource.id)) || undefined;
        }
        if (localUri) {
          await openExternalDocument(localUri, cachedResource.mimeType, document.name);
          return;
        }
      }
      if (cachedResource) {
        const url = await api.createUnitResourceSignedUrl(cachedResource.id);
        await openExternalDocument(url, cachedResource.mimeType, document.name);
        return;
      }
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(document.uri)) {
        throw new Error('This attachment is not stored as a document yet. Ask the lecturer to upload the file.');
      }
      if (user?.id) {
        const cache = await import('../../../services/UnitResourceCache');
        const localUri = await cache.ensureStudentUnitResourceCached(user.id, document.uri);
        if (localUri) {
          await openExternalDocument(localUri, undefined, document.name);
          return;
        }
      }
      const url = await api.createUnitResourceSignedUrl(document.uri);
      await openExternalDocument(url, undefined, document.name);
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
      const pendingFolder = new Directory(Paths.document, 'pending-submissions');
      pendingFolder.create({ idempotent: true, intermediates: true });
      const added: Array<{ name: string; uri: string }> = [];
      for (const asset of res.assets.slice(0, available)) {
        const name = asset.name || 'Attachment';
        const safeName = name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100) || 'attachment';
        const durableCopy = new File(pendingFolder, `${Crypto.randomUUID()}-${safeName}`);
        await new File(asset.uri).copy(durableCopy);
        added.push({ name, uri: durableCopy.uri });
      }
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
    if (submissionOutcome !== 'pending' && submissionOutcome !== 'failed') {
      void removeLocalSubmissionFiles(pickedFiles);
    }
    setSubmitTarget(null);
    setSubmissionNote('');
    setPickedFiles([]);
    setSubmissionOutcome(null);
    setSubmissionError(null);
  };

  const retrySubmissionSync = async () => {
    if (retryingSubmission) return;
    setRetryingSubmission(true);
    try {
      const result = await flushOutboxToSupabase();
      await load();
      const refreshed = unitId ? await api.fetchCachedStudentUnitWorkspace(unitId).catch(() => null) : null;
      if (refreshed) applyWorkspace(refreshed);
      const currentStatus = refreshed?.assignments.find((assignment) => assignment.id === submitTarget?.id)?.submissionStatus;
      if (currentStatus === 'submitted') setSubmissionOutcome('submitted');
      else if (result.failed > 0 || result.synced === 0) {
        Alert.alert('Still not sent', 'Skola could not confirm delivery. Your saved work is still on this device. Try again in a moment.');
      }
    } finally {
      setRetryingSubmission(false);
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
                        {fileKind(r.fileName || r.title)}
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
                <View key={a.id} style={styles.assignmentCard}>
                  <View style={styles.assignmentDetails}>
                    <Text
                      style={[styles.itemTitle, styles.wrapText]}
                      textBreakStrategy="simple"
                      android_hyphenationFrequency="full"
                    >
                      {wrapLongTokens(a.title)}
                    </Text>
                    <Text style={styles.itemSub}>
                      {a.type === 'group' ? 'Group Work' : 'Individual'} · Due{' '}
                      {new Date(a.dueDate).toLocaleDateString()}
                    </Text>
                    {(a.maxAttempts || 1) > 1 || (a.lateCutoffAt && a.lateCutoffAt !== a.dueDate) ? (
                      <Text style={styles.assignmentFinePrint}>
                        {(a.maxAttempts || 1) > 1 ? `${a.maxAttempts} attempts` : ''}
                        {(a.maxAttempts || 1) > 1 && a.lateCutoffAt && a.lateCutoffAt !== a.dueDate ? ' · ' : ''}
                        {a.lateCutoffAt && a.lateCutoffAt !== a.dueDate
                          ? `Late until ${new Date(a.lateCutoffAt).toLocaleDateString()}`
                          : ''}
                      </Text>
                    ) : null}
                    {a.instructions && (
                      <Text
                        style={[styles.assignmentInstructions, styles.wrapText]}
                        textBreakStrategy="simple"
                        android_hyphenationFrequency="full"
                      >
                        {wrapLongTokens(a.instructions)}
                      </Text>
                    )}
                    {(a.taskDocs || []).length > 0 ? (
                      <View style={styles.assignmentFiles}>
                        <Text style={styles.fileSectionLabel}>LECTURER FILE{a.taskDocs!.length > 1 ? 'S' : ''}</Text>
                        {a.taskDocs!.map((document, index) => (
                          <TouchableOpacity
                            key={`${document.uri || document.name}-${index}`}
                            style={styles.fileButton}
                            onPress={() => void handleOpenAssignmentDocument(document)}
                            accessibilityRole="button"
                            accessibilityLabel={`Open lecturer file ${document.name}`}
                          >
                            <Ionicons name={getDocumentIcon(document.name)} size={19} color={getDocumentColor(document.name)} />
                            <Text style={styles.fileButtonText} numberOfLines={1} ellipsizeMode="middle">
                              {document.name}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    ) : null}
                  </View>

                  {(a.attemptHistory || []).length > 0 ? (
                    <View style={styles.submissionSection}>
                      <Text style={styles.fileSectionLabel}>YOUR SUBMISSION</Text>
                      {a.submissionNote ? (
                        <Text style={styles.submissionNote} numberOfLines={3}>{a.submissionNote}</Text>
                      ) : null}
                      {(expandedAttemptHistory === a.id ? a.attemptHistory : a.attemptHistory?.slice(0, 1))?.map((attempt) => (
                        <View key={attempt.id} style={styles.attemptCard}>
                          <View style={styles.attemptSummary}>
                            <Text style={styles.attemptMeta}>Attempt {attempt.attemptNumber} · {new Date(attempt.submittedAt).toLocaleDateString()}</Text>
                            <Text style={[
                              styles.attemptState,
                              { color: attempt.pending ? (a.submissionStatus === 'failed' ? '#fca5a5' : '#facc15') : '#4ade80' },
                            ]}>
                              {attempt.pending ? (a.submissionStatus === 'failed' ? 'Not sent' : 'Syncing') : 'Received'}
                            </Text>
                          </View>
                          {attempt.files.map((file, index) => (
                            <TouchableOpacity
                              key={`${attempt.id}-${index}`}
                              style={styles.fileButton}
                              onPress={() => void handleOpenOwnSubmissionFile(file)}
                              accessibilityRole="button"
                              accessibilityLabel={`Open your submitted file ${file.name}`}
                            >
                              <Ionicons name="attach-outline" size={17} color="#a1a1aa" />
                              <Text style={styles.fileButtonText} numberOfLines={1} ellipsizeMode="middle">
                                {file.name}
                              </Text>
                            </TouchableOpacity>
                          ))}
                          {attempt.grade ? (
                            <Text style={styles.gradeLine}>Grade: {attempt.grade}{attempt.feedback ? ` · ${attempt.feedback}` : ''}</Text>
                          ) : null}
                        </View>
                      ))}
                      {(a.attemptHistory || []).length > 1 ? (
                        <TouchableOpacity
                          onPress={() => setExpandedAttemptHistory((current) => current === a.id ? null : a.id)}
                          accessibilityRole="button"
                        >
                          <Text style={styles.historyToggle}>
                            {expandedAttemptHistory === a.id ? 'Hide earlier attempts' : `Show ${a.attemptHistory!.length - 1} earlier attempt${a.attemptHistory!.length === 2 ? '' : 's'}`}
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  ) : null}

                  <View style={styles.assignmentActions}>
                    {a.submissionStatus === 'failed' ? (
                      <TouchableOpacity style={styles.secondaryAction} onPress={() => void retrySubmissionSync()} accessibilityRole="button" disabled={retryingSubmission}>
                        <Ionicons name="refresh-outline" size={15} color="#00ffd0" />
                        <Text style={styles.secondaryActionText}>{retryingSubmission ? 'Retrying…' : 'Retry send'}</Text>
                      </TouchableOpacity>
                    ) : a.submissionStatus === 'pending' ? (
                      <View style={styles.pendingHint}>
                        <Ionicons name="cloud-upload-outline" size={15} color="#facc15" />
                        <Text style={styles.pendingHintText}>Will send when connected</Text>
                      </View>
                    ) : (a.attemptsUsed || 0) < (a.maxAttempts || 1) ? (
                      <TouchableOpacity style={styles.submitBtn} onPress={() => setSubmitTarget(a)}>
                        <Text style={styles.submitBtnText}>{a.attemptsUsed ? 'Resubmit' : 'Submit'}</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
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
                    name={submissionOutcome === 'submitted' ? 'checkmark-circle' : submissionOutcome === 'pending' ? 'cloud-upload-outline' : 'cloud-offline-outline'}
                    size={42}
                    color={submissionOutcome === 'submitted' ? '#4ade80' : submissionOutcome === 'pending' ? '#facc15' : '#fb7185'}
                  />
                  <Text style={[styles.modalTitle, { textAlign: 'center', marginTop: 12 }]}>
                    {submissionOutcome === 'submitted' ? 'Submission received' : submissionOutcome === 'pending' ? 'Saved for later' : 'Delivery not confirmed'}
                  </Text>
                  <Text style={[styles.helperText, { textAlign: 'center', lineHeight: 20 }]}>
                    {submissionOutcome === 'submitted'
                      ? 'Your lecturer can now review your work. You can find your submission in this assignment.'
                      : submissionOutcome === 'pending'
                        ? 'No internet connection was detected. Your work is saved on this device and will send when internet returns.'
                        : 'Your work is saved on this device, but Skola did not confirm delivery. Wi-Fi can be connected while the submission service is unreachable. Retry when it is available.'}
                  </Text>
                </View>
                {submissionOutcome === 'failed' ? (
                  <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
                    <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#18181b' }]} onPress={closeSubmissionModal}>
                      <Text style={{ color: '#9ca3af', fontWeight: '600' }}>Done</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#00ffd0' }]} onPress={() => void retrySubmissionSync()} disabled={retryingSubmission}>
                      <Text style={{ color: '#000', fontWeight: '700' }}>{retryingSubmission ? 'Retrying…' : 'Retry now'}</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={[styles.modalBtn, { backgroundColor: '#00ffd0', width: '100%', marginTop: 8 }]}
                    onPress={closeSubmissionModal}
                  >
                    <Text style={{ color: '#000', fontWeight: '700' }}>Done</Text>
                  </TouchableOpacity>
                )}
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
                <TouchableOpacity onPress={() => {
                  void removeLocalSubmissionFiles([f]);
                  setPickedFiles((prev) => prev.filter((_, index) => index !== i));
                }}>
                  <Ionicons name="close-circle-outline" size={18} color="#9ca3af" />
                </TouchableOpacity>
              </View>
            ))}
            {submissionError ? (
              <Text style={{ color: '#fca5a5', fontSize: 12, marginBottom: 8 }}>{submissionError}</Text>
            ) : null}
            <Text style={styles.helperText}>
              You’ll see confirmation once Skola receives your work.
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
  assignmentCard: {
    width: '100%',
    minWidth: 0,
    alignItems: 'stretch',
    padding: 14,
    marginBottom: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#29292f',
    backgroundColor: '#0d0d10',
  },
  assignmentDetails: { width: '100%', minWidth: 0, flexShrink: 1 },
  assignmentInstructions: { fontSize: 12, color: '#9ca3af', lineHeight: 18, marginTop: 6 },
  assignmentFinePrint: { fontSize: 11, color: '#71717a', marginTop: 3 },
  wrapText: { width: '100%', maxWidth: '100%', flexShrink: 1, minWidth: 0, alignSelf: 'stretch' },
  assignmentFiles: { marginTop: 12 },
  fileSectionLabel: { color: '#71717a', fontSize: 9, fontWeight: '700', letterSpacing: 0.8, marginBottom: 5 },
  fileButton: {
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingVertical: 9,
    paddingHorizontal: 10,
    marginTop: 4,
    borderRadius: 10,
    backgroundColor: '#17171b',
  },
  fileButtonText: { flex: 1, minWidth: 0, color: '#e4e4e7', fontSize: 12, fontWeight: '500' },
  submissionSection: {
    minWidth: 0,
    marginTop: 12,
    paddingTop: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#29292f',
  },
  submissionNote: { color: '#a1a1aa', fontSize: 12, lineHeight: 17, marginBottom: 5 },
  attemptSummary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  attemptMeta: { color: '#a1a1aa', fontSize: 11, flexShrink: 1 },
  attemptState: { fontSize: 10, fontWeight: '700' },
  gradeLine: { color: '#4ade80', fontSize: 11, marginTop: 5 },
  assignmentActions: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  secondaryAction: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 7, paddingRight: 8 },
  secondaryActionText: { color: '#00ffd0', fontSize: 12, fontWeight: '600' },
  pendingHint: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  pendingHintText: { color: '#facc15', fontSize: 11 },
  historyToggle: { color: '#00cdb0', fontSize: 11, fontWeight: '600', paddingVertical: 6 },
  attemptCard: { width: '100%', minWidth: 0, marginTop: 5 },
  resourceSection: { width: '100%', minWidth: 0, marginBottom: 20 },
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
  resourceAvailability: { fontSize: 10, color: '#70c9a2', marginTop: 3, flexShrink: 1, minWidth: 0 },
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
