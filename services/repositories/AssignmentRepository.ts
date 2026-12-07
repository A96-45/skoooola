import * as Crypto from 'expo-crypto';
import { getDatabase, getLocalSession, withSerializedTransaction } from '../database/LocalDatabase';
import { enqueueOutbox } from '../sync/SyncQueue';
import { File } from 'expo-file-system';
import { fetchCachedMyClassDetails, fetchMyClassDetails } from './ClassRepository';
import { assertLecturerUnitAccess, assertStudentUnitAccess } from './access';
import { ensureGroupWorkspace, getCurrentUnitGroup } from './groupMembership';
import { IS_DEV_TESTING } from '../../config/env';
import { supabase } from '../supabaseClient';
import * as Network from 'expo-network';
import { syncUserNotifications } from '../NotificationSync';
import type {
  Assignment,
  ClassDetail,
  GroupWorkspace,
  HomeSummary,
  SubmissionRecord,
  StudentResult,
  TodayLesson,
  UnitGroupSet,
} from '../types';

function parseJsonArray<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (typeof value !== 'string' || !value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed as T[] : [];
  } catch {
    return [];
  }
}

function formatGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatDateLabel(): string {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
}

async function buildHomeSummary(classes: ClassDetail[]): Promise<HomeSummary> {
  const db = await getDatabase();
  const currentUser = await getLocalSession();
  const primaryClass = classes[0];
  const unitIds = classes.flatMap((cls) => cls.units.map((unit) => unit.id));
  const todayDay = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date().getDay()];

  const todayLessons: TodayLesson[] = classes.flatMap((cls) =>
    cls.units.flatMap((u) =>
      u.lessons
        .filter((l) => l.day.toLowerCase().startsWith(todayDay.toLowerCase()))
        .map((l) => ({
          id: l.id,
          unitId: u.id,
          unitCode: u.code,
          unitName: u.title,
          day: l.day,
          time: `${l.startTime}–${l.endTime}`,
          venue: l.venue,
          status: l.status,
          lecturer: u.lecturers[0] || '',
          onlineLink: l.onlineLink,
          statusNote: l.statusNote,
        }))
    )
  );

  const placeholders = unitIds.map(() => '?').join(', ');
  const aRows = unitIds.length
    ? await db.getAllAsync<any>(
        `SELECT * FROM assignments WHERE unit_id IN (${placeholders}) ORDER BY due_date ASC`,
        ...unitIds
      )
    : [];
  const exRows = unitIds.length
    ? await db.getAllAsync<any>(
        `SELECT * FROM assessments WHERE unit_id IN (${placeholders})`,
        ...unitIds
      )
    : [];
  const relevantSubmissions = currentUser && unitIds.length
    ? await db.getAllAsync<any>(
        `SELECT s.*, COALESCE(a.unit_code, u.code, '') AS unit_code,
                COALESCE(a.type, CASE WHEN s.is_group = 1 THEN 'group' ELSE 'individual' END) AS assignment_type
         FROM submissions s
         LEFT JOIN assignments a ON a.id = s.assignment_id
         LEFT JOIN units u ON u.id = s.unit_id
         WHERE s.unit_id IN (${placeholders}) AND s.sync_status = 'submitted'
         ORDER BY s.submitted_at DESC`,
        ...unitIds
      )
    : [];
  const belongsToCurrentUser = (row: any) => {
    if (!currentUser) return false;
    if (row.submitter_user_id === currentUser.id) return true;
    const memberIds = parseJsonArray<string>(row.members_snapshot_user_ids_json);
    return memberIds.includes(currentUser.id);
  };
  const resultRows = relevantSubmissions.filter((row) =>
    row.released && row.grade != null && String(row.grade).trim() !== '' && belongsToCurrentUser(row)
  );
  const submissionsByAssignment = new Map<string, any>();
  for (const submission of relevantSubmissions) {
    if (belongsToCurrentUser(submission) && !submissionsByAssignment.has(submission.assignment_id)) {
      submissionsByAssignment.set(submission.assignment_id, submission);
    }
  }
  const seenAssignmentResults = new Set<string>();
  const results: StudentResult[] = resultRows
    .filter((r) => {
      if (seenAssignmentResults.has(r.assignment_id)) return false;
      seenAssignmentResults.add(r.assignment_id);
      return true;
    })
    .map((r) => ({
      id: r.id,
      assignmentId: r.assignment_id,
      title: r.assignment_title,
      unitId: r.unit_id,
      unitCode: r.unit_code,
      type: r.is_group ? 'group' : r.assignment_type,
      grade: r.grade,
      feedback: r.feedback || undefined,
    }));
  const unreadAl = await db.getFirstAsync<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM alerts
     WHERE read = 0 AND recipient_user_id = ?`,
    currentUser?.id || ''
  );

  return {
    greeting: formatGreeting(),
    date: formatDateLabel(),
    classLabel: primaryClass
      ? `${primaryClass.name} · ${primaryClass.university}`
      : 'No class joined yet',
    alertsCount: unreadAl?.cnt ?? 0,
    todayLessons,
    assignments: aRows.map((r) => {
      const submission = submissionsByAssignment.get(r.id);
      return {
        id: r.id,
        unitId: r.unit_id,
        unitCode: r.unit_code,
        title: r.title,
        instructions: r.instructions || undefined,
        taskDocs: parseJsonArray<{ name: string; uri?: string }>(r.task_docs_json),
        type: r.type,
        dueDate: r.due_date,
        submitted: !!submission,
        submissionNote: submission?.content_note || undefined,
        submittedFiles: submission?.document_name ? [submission.document_name] : [],
      };
    }),
    results,
    assessments: exRows.map((r) => ({
      id: r.id,
      unitId: r.unit_id,
      unitCode: r.unit_code,
      unitName: r.unit_name,
      type: r.type,
      date: r.date || null,
      venue: r.venue || undefined,
      status: r.status,
    })),
  };
}

export async function fetchHomeSummary(): Promise<HomeSummary> {
  const classes = await fetchMyClassDetails();
  const db = await getDatabase();
  const user = await getLocalSession();
  if (user) await syncUserNotifications(db, user.id);
  return buildHomeSummary(classes);
}

export async function fetchCachedHomeSummary(): Promise<HomeSummary | null> {
  const classes = await fetchCachedMyClassDetails();
  return classes ? buildHomeSummary(classes) : null;
}

export async function submitStudentAssignment(
  assignmentId: string,
  note: string,
  files: Array<{ name: string; uri?: string }> = []
): Promise<'submitted' | 'pending' | 'failed'> {
  const db = await getDatabase();
  const currentUser = await getLocalSession();
  if (!currentUser) throw new Error('Sign in before submitting an assignment.');
  if (!note.trim() && files.length === 0) {
    throw new Error('Add a submission note or attach at least one file.');
  }
  const a = await db.getFirstAsync<any>(`SELECT * FROM assignments WHERE id = ?`, assignmentId);
  if (!a) throw new Error('Assignment not found.');
  await assertStudentUnitAccess(db, a.unit_id);

  const unit = await db.getFirstAsync<any>(
    `SELECT u.class_id, c.university
     FROM units u JOIN classes c ON c.id = u.class_id WHERE u.id = ?`,
    a.unit_id
  );
  if (!unit) throw new Error('Assignment unit no longer exists.');
  const group = a.type === 'group'
    ? await getCurrentUnitGroup(db, a.unit_id, currentUser.id, a.id)
    : null;
  if (a.type === 'group' && !group) {
    throw new Error('You are not assigned to a group for this unit yet.');
  }
  const studentOrGroupName = group?.name || currentUser.name;
  const memberSnapshot = group?.members || [currentUser.name];
  const memberUserIds = group?.memberUserIds || [currentUser.id];
  if (!memberUserIds.includes(currentUser.id)) {
    throw new Error('This account is not part of the assigned group.');
  }
  const priorRows = await db.getAllAsync<any>(
    `SELECT * FROM submissions WHERE assignment_id = ? ORDER BY attempt_number DESC, submitted_at DESC`,
    assignmentId,
  );
  const attemptsUsed = priorRows.filter((row) => {
    if (group) return row.group_id === group.id || (
      !row.group_id && JSON.parse(row.members_snapshot_user_ids_json || '[]').includes(currentUser.id)
    );
    return !row.is_group && row.submitter_user_id === currentUser.id;
  }).length;
  const maxAttempts = Math.max(1, Number(a.max_attempts) || 1);
  if (attemptsUsed >= maxAttempts) throw new Error('You have used all allowed attempts for this assignment.');
  const attemptNumber = attemptsUsed + 1;
  const groupId = group?.id || null;
  const idempotencyKey = `sub:${assignmentId}:${groupId || currentUser.id}:attempt:${attemptNumber}`;
  let submissionId = Crypto.randomUUID();
  const fileNames = files.map((f) => f.name);
  const now = new Date().toISOString();
  const submittedAt = new Date().toISOString();

  await withSerializedTransaction(db, async () => {
    await db.runAsync(
      `INSERT OR IGNORE INTO submissions
        (id, assignment_id, assignment_title, unit_id, university, student_or_group_name,
         is_group, members_snapshot_json, members_snapshot_user_ids_json, submitter_user_id,
         group_id, attempt_number, submitted_at, content_note, document_name, file_uri, grading_mode,
         opened_by_lecturer, released, idempotency_key, sync_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 'pending')`,
      submissionId,
      a.id,
      a.title,
      a.unit_id,
      unit.university,
      studentOrGroupName,
      a.type === 'group' ? 1 : 0,
      JSON.stringify(memberSnapshot),
      JSON.stringify(memberUserIds),
      currentUser.id,
      groupId,
      attemptNumber,
      now,
      note.trim(),
      fileNames[0] || null,
      files[0]?.uri || null,
      a.type === 'group' ? 'shared' : 'individual',
      idempotencyKey
    );

  });
  const persistedSubmission = await db.getFirstAsync<{ id: string }>(
    `SELECT id FROM submissions WHERE idempotency_key = ?`, idempotencyKey,
  );
  if (persistedSubmission) submissionId = persistedSubmission.id;

  const payload = {
    submissionId,
    assignmentId: a.id,
    unitId: a.unit_id,
    assignmentTitle: a.title,
    unitCode: a.unit_code,
    university: unit.university,
    studentOrGroupName,
    isGroup: a.type === 'group',
    memberUserIds,
    memberNames: memberSnapshot,
    contentNote: note.trim(),
    files,
    idempotencyKey,
    clientAttemptAt: submittedAt,
    groupId,
    attemptNumber,
  };
  if (IS_DEV_TESTING) {
    await db.runAsync(`UPDATE submissions SET sync_status = 'submitted' WHERE id = ?`, submissionId);
    return 'submitted';
  }
  const network = await Network.getNetworkStateAsync().catch(() => null);
  if (network && (network.isConnected === false || network.isInternetReachable === false)) {
    await queueSubmissionForRetry(db, payload, idempotencyKey, submissionId);
    return 'pending';
  }
  try {
    const receipt = await publishAssignmentSubmission(payload);
    await db.runAsync(
      `UPDATE submissions SET sync_status = 'submitted', submitted_at = ?, attempt_number = ?, offline_delivery = ?, late_submission = ?, remote_files_json = ? WHERE id = ?`,
      receipt.submittedAt, receipt.attemptNumber, receipt.offlineDelivery ? 1 : 0, receipt.lateSubmission ? 1 : 0, JSON.stringify(files.map((file, index) => ({
        name: file.name,
        path: `${a.unit_id}/${currentUser.id}/${submissionId}/${index}-${safeFileName(file.name)}`,
      }))), submissionId,
    );
    await removeLocalSubmissionFiles(files);
    return 'submitted';
  } catch (error) {
    await db.runAsync(`UPDATE submissions SET sync_status = 'pending' WHERE id = ?`, submissionId);
    await queueSubmissionForRetry(db, payload, idempotencyKey, submissionId);
    const message = error instanceof Error ? error.message : 'The server did not confirm delivery.';
    await db.runAsync(
      `UPDATE sync_outbox SET status = 'failed', last_error = ?, updated_at = ? WHERE idempotency_key = ?`,
      message.slice(0, 500), new Date().toISOString(), idempotencyKey,
    );
    return 'failed';
  }
}

export async function removeLocalSubmissionFiles(files: Array<{ uri?: string }>): Promise<void> {
  for (const file of files) {
    if (!file.uri) continue;
    try { new File(file.uri).delete(); } catch { /* A retry may already have cleaned this file. */ }
  }
}

async function queueSubmissionForRetry(
  db: Awaited<ReturnType<typeof getDatabase>>,
  payload: Parameters<typeof publishAssignmentSubmission>[0],
  idempotencyKey: string,
  submissionId: string,
): Promise<void> {
  await enqueueOutbox(db, {
    entityType: 'submission', entityId: submissionId, operation: 'submit', idempotencyKey, payload,
  });
}

function safeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-120) || 'submission-file';
}

export async function publishAssignmentSubmission(payload: {
  submissionId: string; assignmentId: string; unitId: string; assignmentTitle: string;
  unitCode: string; university: string; studentOrGroupName: string; isGroup: boolean;
  memberUserIds: string[]; contentNote: string; files: Array<{ name: string; uri?: string }>;
  memberNames: string[];
  idempotencyKey: string;
  clientAttemptAt?: string;
  groupId?: string | null;
  attemptNumber?: number;
}): Promise<{ submittedAt: string; attemptNumber: number; offlineDelivery: boolean; lateSubmission: boolean }> {
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) throw new Error('Sign in again before submitting your work.');
  const db = await getDatabase();
  const session = await getLocalSession();
  if (!session || session.id !== auth.user.id) throw new Error('Your local and server accounts do not match.');
  await assertStudentUnitAccess(db, payload.unitId);
  const { data: existing, error: existingError } = await supabase
    .from('class_unit_submissions').select('id, submitted_at, attempt_number, offline_delivery, late_submission')
    .eq('idempotency_key', payload.idempotencyKey).maybeSingle();
  if (existingError) throw existingError;
  const files: Array<{ name: string; path: string; size: number }> = [];
  for (const [index, file] of (existing ? [] : payload.files).entries()) {
    if (!file.uri) throw new Error(`The file “${file.name}” is not available on this device.`);
    const response = await fetch(file.uri);
    if (!response.ok) throw new Error(`Could not read “${file.name}” for upload.`);
    const bytes = await response.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > 20 * 1024 * 1024) {
      throw new Error(`“${file.name}” is empty or exceeds the 20 MB limit.`);
    }
    const path = `${payload.unitId}/${auth.user.id}/${payload.submissionId}/${index}-${safeFileName(file.name)}`;
    const { error } = await supabase.storage.from('assignment-submissions').upload(path, bytes, {
      upsert: true,
      contentType: 'application/octet-stream',
    });
    if (error) throw error;
    files.push({ name: file.name, path, size: bytes.byteLength });
  }
  if (existing) return {
    submittedAt: existing.submitted_at,
    attemptNumber: existing.attempt_number,
    offlineDelivery: existing.offline_delivery,
    lateSubmission: existing.late_submission,
  };
  const { data, error } = await supabase.rpc('submit_unit_assignment', {
    p_submission_id: payload.submissionId,
    p_assignment_id: payload.assignmentId,
    p_class_unit_id: payload.unitId,
    p_idempotency_key: payload.idempotencyKey,
    p_content_note: payload.contentNote,
    p_files: files,
    p_client_attempt_at: payload.clientAttemptAt || new Date().toISOString(),
    p_group_id: payload.groupId || null,
  });
  if (error) throw error;
  if (!data || typeof data !== 'object' || !('submission_id' in data)) {
    throw new Error('The server did not confirm the submission receipt.');
  }
  const receipt = data as { submitted_at?: string; attempt_number?: number; offline_delivery?: boolean; late_submission?: boolean };
  return {
    submittedAt: receipt.submitted_at || new Date().toISOString(),
    attemptNumber: receipt.attempt_number || payload.attemptNumber || 1,
    offlineDelivery: Boolean(receipt.offline_delivery),
    lateSubmission: Boolean(receipt.late_submission),
  };
}

export async function syncRemoteUnitSubmissions(unitId: string): Promise<void> {
  if (IS_DEV_TESTING) return;
  const { data, error } = await supabase.from('class_unit_submissions')
    .select('*').eq('class_unit_id', unitId).order('submitted_at', { ascending: false });
  if (error) throw error;
  const db = await getDatabase();
  const unit = await db.getFirstAsync<{ code: string; university: string }>(
    `SELECT u.code, c.university FROM units u JOIN classes c ON c.id = u.class_id WHERE u.id = ?`, unitId,
  );
  if (!unit) return;
  for (const row of data || []) {
    const files = Array.isArray(row.files) ? row.files as Array<{ name: string; path: string }> : [];
    await db.runAsync(
      `INSERT INTO submissions
       (id, assignment_id, assignment_title, unit_id, university, student_or_group_name,
        is_group, members_snapshot_json, members_snapshot_user_ids_json, submitter_user_id,
        submitted_at, content_note, document_name, file_uri, grading_mode, opened_by_lecturer,
        grade, feedback, released, idempotency_key, sync_status, remote_files_json, attempt_number, group_id, offline_delivery, late_submission)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 'submitted', ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET submitted_at = excluded.submitted_at,
        content_note = excluded.content_note, document_name = excluded.document_name,
        file_uri = excluded.file_uri,
        grade = excluded.grade, feedback = excluded.feedback, released = excluded.released,
        sync_status = 'submitted', remote_files_json = excluded.remote_files_json,
        attempt_number = excluded.attempt_number, group_id = excluded.group_id,
        offline_delivery = excluded.offline_delivery, late_submission = excluded.late_submission`,
      row.id, row.assignment_id, row.assignment_title || 'Assignment', unitId, unit.university,
      row.student_or_group_name, row.group_id ? 1 : 0, JSON.stringify(row.member_names || []),
      JSON.stringify(row.member_user_ids || []), row.submitter_user_id, row.submitted_at,
      row.content_note || '', files[0]?.name || null,
      files[0] ? `submission://${files[0].path}` : null, row.group_id ? 'shared' : 'individual',
      row.grade || null, row.feedback || null, row.released_at ? 1 : 0,
      row.idempotency_key, JSON.stringify(files), row.attempt_number || 1, row.group_id || null,
      row.offline_delivery ? 1 : 0, row.late_submission ? 1 : 0,
    );
  }
}

export async function createSubmissionSignedUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from('assignment-submissions').createSignedUrl(path, 60);
  if (error || !data?.signedUrl) throw new Error(error?.message || 'Could not open the submitted document.');
  return data.signedUrl;
}

export async function fetchUnitSubmissionsByUniversity(unitId: string): Promise<
  Array<{
    university: string;
    assignments: Array<{
      assignment: Assignment;
      submissions: SubmissionRecord[];
    }>;
  }>
> {
  const db = await getDatabase();
  await assertLecturerUnitAccess(db, unitId);
  if (!IS_DEV_TESTING) {
    try { await syncRemoteUnitSubmissions(unitId); } catch (error) {
      console.warn('Could not refresh shared assignment submissions:', error);
    }
  }
  const unit = await db.getFirstAsync<{ code: string; university: string }>(
    `SELECT u.code, u.title, c.university
     FROM units u JOIN classes c ON c.id = u.class_id WHERE u.id = ?`,
    unitId
  );
  if (!unit) throw new Error('Unit not found.');
  const aRows = await db.getAllAsync<any>(`SELECT * FROM assignments WHERE unit_id = ?`, unitId);
  const assignMap: Record<string, Assignment> = {};
  for (const r of aRows) {
    assignMap[r.id] = {
      id: r.id,
      unitId: r.unit_id,
      unitCode: r.unit_code,
      title: r.title,
      instructions: r.instructions || undefined,
      taskDocs: JSON.parse(r.task_docs_json || '[]'),
      type: r.type,
      dueDate: r.due_date,
      submitted: !!r.submitted,
      submissionNote: r.submission_note || undefined,
      submittedFiles: JSON.parse(r.submitted_files_json || '[]'),
      grade: r.grade || undefined,
      feedback: r.feedback || undefined,
    };
  }

  const rows = await db.getAllAsync<any>(
    `SELECT * FROM submissions WHERE unit_id = ? AND sync_status = 'submitted' ORDER BY submitted_at DESC`,
    unitId
  );
  const gradeHistory = new Map<string, NonNullable<SubmissionRecord['gradeHistory']>>();
  if (!IS_DEV_TESTING && rows.length) {
    const { data: events, error: historyError } = await supabase
      .from('class_unit_grading_events')
      .select('submission_id, version, grade, feedback, released_at')
      .in('submission_id', rows.map((row) => row.id))
      .order('version', { ascending: true });
    if (!historyError) {
      for (const event of events || []) {
        const history = gradeHistory.get(event.submission_id) || [];
        history.push({
          version: event.version,
          grade: event.grade,
          feedback: event.feedback || '',
          releasedAt: event.released_at,
        });
        gradeHistory.set(event.submission_id, history);
      }
    }
  }

  const uniMap: Record<
    string,
    Record<string, { assignment: Assignment; submissions: SubmissionRecord[] }>
  > = {};

  for (const r of rows) {
    const sub: SubmissionRecord = {
      id: r.id,
      assignmentId: r.assignment_id,
      assignmentTitle: r.assignment_title,
      unitId: r.unit_id,
      university: r.university,
      studentOrGroupName: r.student_or_group_name,
      isGroup: !!r.is_group,
      membersSnapshot: JSON.parse(r.members_snapshot_json || '[]'),
      submittedAt: r.submitted_at,
      attemptNumber: Number(r.attempt_number) || 1,
      offlineDelivery: !!r.offline_delivery,
      lateSubmission: !!r.late_submission,
      gradeHistory: gradeHistory.get(r.id) || [],
      contentNote: r.content_note,
      documentName: r.document_name || undefined,
      fileUri: r.file_uri || undefined,
      gradingMode: r.grading_mode,
      openedByLecturer: !!r.opened_by_lecturer,
      grade: r.grade || undefined,
      feedback: r.feedback || undefined,
      released: !!r.released,
    };
    if (!uniMap[sub.university]) uniMap[sub.university] = {};
    if (!uniMap[sub.university][sub.assignmentId]) {
      const fallbackAssign: Assignment = assignMap[sub.assignmentId] || {
        id: sub.assignmentId,
        unitId: sub.unitId,
        unitCode: unit.code,
        title: sub.assignmentTitle,
        type: sub.isGroup ? 'group' : 'individual',
        dueDate: '',
        submitted: true,
      };
      uniMap[sub.university][sub.assignmentId] = {
        assignment: fallbackAssign,
        submissions: [],
      };
    }
    uniMap[sub.university][sub.assignmentId].submissions.push(sub);
  }

  return Object.entries(uniMap).map(([university, byAssign]) => ({
    university,
    assignments: Object.values(byAssign),
  }));
}

export async function markSubmissionOpened(submissionId: string): Promise<void> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ unit_id: string }>(
    `SELECT unit_id FROM submissions WHERE id = ?`,
    submissionId
  );
  if (!row) throw new Error('Submission not found.');
  await assertLecturerUnitAccess(db, row.unit_id);
  await db.runAsync(`UPDATE submissions SET opened_by_lecturer = 1 WHERE id = ?`, submissionId);
}

export async function gradeAndReleaseSubmission(
  submissionId: string,
  grade: string,
  feedback: string,
  gradingMode: SubmissionRecord['gradingMode']
): Promise<void> {
  const db = await getDatabase();
  const sub = await db.getFirstAsync<any>(`SELECT * FROM submissions WHERE id = ?`, submissionId);
  if (!sub) throw new Error('Submission not found.');
  await assertLecturerUnitAccess(db, sub.unit_id);

  const now = new Date().toISOString();
  const recipients: string[] = JSON.parse(sub.members_snapshot_user_ids_json || '[]');
  if (recipients.length === 0 && sub.submitter_user_id) recipients.push(sub.submitter_user_id);
  const effectiveGradingMode = sub.is_group ? 'shared' : gradingMode;
  if (!IS_DEV_TESTING) {
    const { data, error } = await supabase.rpc('release_assignment_grade', {
      p_submission_id: submissionId,
      p_grade: grade.trim(),
      p_feedback: feedback.trim(),
      p_grading_mode: effectiveGradingMode,
    });
    if (error) throw error;
    if (!data || typeof data !== 'object' || !('released_at' in data)) {
      throw new Error('This submission has not synchronized to the shared system yet. Grade release was not recorded.');
    }
  }
  await withSerializedTransaction(db, async () => {
    await db.runAsync(
      `UPDATE submissions SET grade = ?, feedback = ?, grading_mode = ?, released = 1, opened_by_lecturer = 1 WHERE id = ?`,
      grade, feedback, effectiveGradingMode, submissionId
    );
    if (IS_DEV_TESTING) {
      for (const recipient of recipients) {
        await db.runAsync(
          `INSERT INTO alerts (id, unit_id, title, body, created_at, read, type, recipient_user_id)
           VALUES (?, ?, ?, ?, ?, 0, 'assignment', ?)`,
          Crypto.randomUUID(), sub.unit_id,
          `Grade released: ${sub.assignment_title}`,
          `Your result is ${grade}${feedback ? ` · ${feedback}` : ''}`,
          now, recipient,
        );
      }
    }
  });
}

export async function createAssignmentWithAutoGroups(input: {
  unitId: string;
  title: string;
  instructions: string;
  type: 'individual' | 'group';
  daysUntilDue?: number;
  dueDate?: string;
  maxAttempts?: number;
  lateGraceHours?: number;
  groupSize?: number;
  taskDocNames?: string[];
  taskDocs?: Array<{ name: string; uri?: string }>;
}): Promise<boolean> {
  const { unitId } = input;
  const db = await getDatabase();
  const currentUser = await assertLecturerUnitAccess(db, unitId);
  const unit = await db.getFirstAsync<any>(`SELECT * FROM units WHERE id = ?`, unitId);
  if (!unit) throw new Error('Unit not found.');

  const assignmentId = Crypto.randomUUID();
  const now = new Date().toISOString();
  const dueDate = input.dueDate ||
    (input.daysUntilDue !== undefined
      ? new Date(Date.now() + input.daysUntilDue * 86400 * 1000).toISOString()
      : '');
  if (!input.title.trim()) throw new Error('Assignment title is required.');
  const maxAttempts = input.maxAttempts ?? 1;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10) {
    throw new Error('Allowed attempts must be between one and ten.');
  }
  const lateGraceHours = input.lateGraceHours ?? 0;
  if (!Number.isInteger(lateGraceHours) || lateGraceHours < 0 || lateGraceHours > 168) {
    throw new Error('Late grace must be between zero and 168 hours.');
  }
  if (!dueDate || Number.isNaN(new Date(dueDate).getTime())) {
    throw new Error('A valid assignment deadline is required.');
  }
  if (input.daysUntilDue !== undefined && input.daysUntilDue < 0) {
    throw new Error('Assignment deadline cannot be in the past.');
  }
  if (input.type === 'group' && input.groupSize !== undefined &&
      (!Number.isInteger(input.groupSize) || input.groupSize < 2)) {
    throw new Error('Group size must be an integer of at least two students.');
  }
  const taskDocs: Array<{ name: string; uri?: string }> =
    input.taskDocs ||
    (input.taskDocNames || []).map((name) => ({ name }));
  let assignmentPayload: Record<string, unknown> = {};
  const lateCutoffAt = new Date(new Date(dueDate).getTime() + lateGraceHours * 60 * 60 * 1000).toISOString();

  await withSerializedTransaction(db, async () => {
    await db.runAsync(
      `INSERT INTO assignments (id, unit_id, unit_code, title, instructions, task_docs_json, type, due_date, submitted, max_attempts, late_cutoff_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      assignmentId, unitId, unit.code, input.title.trim(), input.instructions.trim(),
      JSON.stringify(taskDocs), input.type, dueDate, maxAttempts, lateCutoffAt
    );

    if (input.type === 'group') {
      const membersRows = await db.getAllAsync<{ user_id: string; name: string }>(
        `SELECT cm.user_id, cm.name FROM unit_enrollments ue
         JOIN class_members cm ON cm.id = ue.member_id
         WHERE ue.unit_id = ? AND cm.user_id IS NOT NULL
         ORDER BY cm.joined_at, cm.name`,
        unitId
      );
      if (membersRows.length < 2) {
        throw new Error('At least two enrolled student accounts are required for group assignments.');
      }
      const pool = [...membersRows];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }

      const size = input.groupSize || 3;
      const groups: UnitGroupSet['groups'] = [];
      let gNum = 1;
      for (let i = 0; i < pool.length; i += size) {
        const slice = pool.slice(i, i + size);
        const doc = taskDocs.length > 0 ? taskDocs[(gNum - 1) % taskDocs.length] : null;
        const leader = slice[Math.floor(Math.random() * slice.length)];
        groups.push({
          id: Crypto.randomUUID(),
          name: `Group ${gNum}`,
          members: slice.map((member) => member.name),
          memberUserIds: slice.map((member) => member.user_id),
          leaderUserId: leader.user_id,
          leaderName: leader.name,
          task: doc ? `${input.title}: ${doc.name}` : input.instructions || input.title,
          submitted: false,
        });
        gNum++;
      }

      await db.runAsync(
        `INSERT INTO unit_group_sets (id, unit_id, name, published, groups_json, assignment_id)
         VALUES (?, ?, ?, 1, ?, ?)`,
        Crypto.randomUUID(), unitId, `${input.title.trim()} Groups`, JSON.stringify(groups), assignmentId
      );
      for (const group of groups) {
        await ensureGroupWorkspace(db, unitId, group);
      }
    }

    const enrolledMembers = await db.getAllAsync<{ user_id: string }>(
      `SELECT cm.user_id FROM unit_enrollments ue
       JOIN class_members cm ON cm.id = ue.member_id
       WHERE ue.unit_id = ? AND cm.user_id IS NOT NULL`,
      unitId
    );
    for (const member of enrolledMembers) {
      await db.runAsync(
        `INSERT INTO alerts
           (id, unit_id, recipient_user_id, title, body, created_at, read, type)
         VALUES (?, ?, ?, ?, ?, ?, 0, 'assignment')`,
        Crypto.randomUUID(), unitId, member.user_id,
        `New ${input.type === 'group' ? 'Group' : 'Individual'} Assignment (${unit.code})`,
        input.title.trim(), now
      );
    }
    const groupSet = input.type === 'group'
      ? await db.getFirstAsync<{ groups_json: string }>(
          `SELECT groups_json FROM unit_group_sets WHERE assignment_id = ?`, assignmentId,
        )
      : null;
    const assignmentGroups = groupSet ? JSON.parse(groupSet.groups_json) : [];
    assignmentPayload = {
      id: assignmentId, unit_id: unitId, unit_code: unit.code,
      title: input.title.trim(), instructions: input.instructions.trim(),
      task_docs: taskDocs, type: input.type, due_date: dueDate, created_at: now,
      max_attempts: maxAttempts, groups: assignmentGroups,
      late_cutoff_at: lateCutoffAt,
    };
    await enqueueOutbox(db, {
      entityType: 'assignment',
      entityId: assignmentId,
      operation: 'create',
      payload: {
        assignmentId, unitId, lecturerUserId: currentUser.id,
        assignment: assignmentPayload,
      },
    });
  });

  if (!IS_DEV_TESTING) {
    const { error } = await supabase.rpc('publish_unit_assignment_notification', {
      p_class_unit_id: unitId,
      p_assignment_id: assignmentId,
      p_payload: assignmentPayload,
    });
    return !error;
  }
  return true;
}

export async function publishGroupSetWithTasks(
  unitId: string,
  setName: string,
  groupCount: number,
  mode: 'same' | 'different',
  tasks: string[]
): Promise<void> {
  const db = await getDatabase();
  const currentUser = await assertLecturerUnitAccess(db, unitId);
  const unit = await db.getFirstAsync<any>(`SELECT * FROM units WHERE id = ?`, unitId);
  if (!unit) throw new Error('Unit not found.');
  if (!Number.isInteger(groupCount) || groupCount < 1) {
    throw new Error('Group count must be a positive whole number.');
  }
  if (!setName.trim()) throw new Error('Group set name is required.');

  const membersRows = await db.getAllAsync<{ user_id: string; name: string }>(
    `SELECT cm.user_id, cm.name FROM unit_enrollments ue
     JOIN class_members cm ON cm.id = ue.member_id
     WHERE ue.unit_id = ? AND cm.user_id IS NOT NULL
     ORDER BY cm.joined_at, cm.name`,
    unitId
  );
  if (membersRows.length === 0) throw new Error('No student accounts are enrolled in this unit.');
  const count = Math.max(1, Math.min(groupCount, membersRows.length));
  const groups: UnitGroupSet['groups'] = Array.from({ length: count }, (_, i) => ({
    id: Crypto.randomUUID(),
    name: `Group ${i + 1}`,
    members: [],
    memberUserIds: [],
    task: mode === 'same' ? tasks[0] || undefined : tasks[i] || undefined,
    submitted: false,
  }));

  membersRows.forEach((member, idx) => {
    groups[idx % count].members.push(member.name);
    groups[idx % count].memberUserIds?.push(member.user_id);
  });
  for (const group of groups) {
    const memberIndex = Math.floor(Math.random() * group.members.length);
    group.leaderName = group.members[memberIndex];
    group.leaderUserId = group.memberUserIds?.[memberIndex];
  }

  await withSerializedTransaction(db, async () => {
    await db.runAsync(
      `INSERT INTO unit_group_sets (id, unit_id, name, published, groups_json) VALUES (?, ?, ?, 1, ?)`,
      Crypto.randomUUID(), unitId, setName.trim(), JSON.stringify(groups)
    );
    for (const group of groups) {
      await ensureGroupWorkspace(db, unitId, group);
    }
    await enqueueOutbox(db, {
      entityType: 'unit_group_set',
      entityId: unitId,
      operation: 'create',
      payload: { unitId, lecturerUserId: currentUser.id, setName, groups },
    });
  });
}

export async function reshuffleGroupSet(groupSetId: string): Promise<void> {
  const db = await getDatabase();
  const gs = await db.getFirstAsync<any>(`SELECT * FROM unit_group_sets WHERE id = ?`, groupSetId);
  if (!gs) return;
  await assertLecturerUnitAccess(db, gs.unit_id);
  const groups: UnitGroupSet['groups'] = JSON.parse(gs.groups_json || '[]');
  if (groups.length === 0 || groups.some((group) => group.members.length === 0)) {
    throw new Error('Cannot reshuffle a group set with an empty group.');
  }
  const allMembers = groups.flatMap((group) =>
    group.members.map((name, index) => ({
      name,
      userId: group.memberUserIds?.[index],
    }))
  );
  for (let i = allMembers.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [allMembers[i], allMembers[j]] = [allMembers[j], allMembers[i]];
  }
  groups.forEach((group) => {
    group.members = [];
    group.memberUserIds = [];
  });
  allMembers.forEach((member, idx) => {
    groups[idx % groups.length].members.push(member.name);
    if (member.userId) groups[idx % groups.length].memberUserIds?.push(member.userId);
  });
  await withSerializedTransaction(db, async () => {
    for (const group of groups) {
      const leaderIndex = Math.floor(Math.random() * group.members.length);
      group.leaderName = group.members[leaderIndex];
      group.leaderUserId = group.memberUserIds?.[leaderIndex];
      await db.runAsync(
        `UPDATE group_workspaces_scoped
         SET leader_name = ?, leader_user_id = ?, updated_at = ?
         WHERE group_id = ?`,
        group.leaderName, group.leaderUserId || null, new Date().toISOString(), group.id
      );
    }

    await db.runAsync(
      `UPDATE unit_group_sets SET groups_json = ? WHERE id = ?`,
      JSON.stringify(groups), groupSetId
    );
    await enqueueOutbox(db, {
      entityType: 'unit_group_set',
      entityId: groupSetId,
      operation: 'update',
      payload: { groupSetId, groups },
    });
  });
}

// ── Simple Collaborative Group Document Workspace ──

export async function updateGroupWorkspaceDraft(
  unitId: string,
  draftText: string
): Promise<GroupWorkspace | null> {
  const db = await getDatabase();
  const currentUser = await assertStudentUnitAccess(db, unitId);
  const group = await getCurrentUnitGroup(db, unitId, currentUser.id);
  if (!group) throw new Error('You are not assigned to a group for this unit.');
  await ensureGroupWorkspace(db, unitId, group);
  const row = await db.getFirstAsync<any>(
    `SELECT * FROM group_workspaces_scoped WHERE group_id = ?`,
    group.id
  );
  if (!row) throw new Error('Group workspace could not be loaded.');
  if (row.submitted) throw new Error('This group has already submitted its work.');

  const now = new Date().toISOString();
  await db.runAsync(
    `UPDATE group_workspaces_scoped SET shared_draft = ?, updated_at = ? WHERE group_id = ?`,
    draftText, now, group.id
  );
  await enqueueOutbox(db, {
    entityType: 'group_workspace',
    entityId: group.id,
    operation: 'update',
    payload: { unitId, groupId: group.id, userId: currentUser.id, authorName: currentUser.name, draftLength: draftText.length },
  });

  return {
    leaderName: row.leader_name,
    leaderUserId: row.leader_user_id || undefined,
    sharedDraft: draftText,
    files: JSON.parse(row.files_json || '[]'),
    revisions: JSON.parse(row.revisions_json || '[]'),
    submitted: !!row.submitted,
    submittedAt: row.submitted_at || undefined,
    submittedBy: row.submitted_by || undefined,
  };
}

export async function attachGroupWorkspaceFiles(
  unitId: string,
  files: Array<{ name: string; uri?: string }>
): Promise<GroupWorkspace | null> {
  const db = await getDatabase();
  const currentUser = await assertStudentUnitAccess(db, unitId);
  const group = await getCurrentUnitGroup(db, unitId, currentUser.id);
  if (!group) throw new Error('You are not assigned to a group for this unit.');
  await ensureGroupWorkspace(db, unitId, group);
  const row = await db.getFirstAsync<any>(
    `SELECT * FROM group_workspaces_scoped WHERE group_id = ?`,
    group.id
  );
  if (!row) throw new Error('Group workspace could not be loaded.');
  if (row.submitted) throw new Error('This group has already submitted its work.');

  const existingFiles: GroupWorkspace['files'] = JSON.parse(row.files_json || '[]');
  const now = new Date().toISOString();
  const added = files.map((f, idx) => ({
    id: Crypto.randomUUID(),
    name: f.name,
    uri: f.uri,
    addedBy: currentUser.name,
    addedAt: now,
  }));
  const merged = [...existingFiles, ...added];

  await db.runAsync(
    `UPDATE group_workspaces_scoped SET files_json = ?, updated_at = ? WHERE group_id = ?`,
    JSON.stringify(merged), now, group.id
  );

  return {
    leaderName: row.leader_name,
    leaderUserId: row.leader_user_id || undefined,
    sharedDraft: row.shared_draft,
    files: merged,
    revisions: JSON.parse(row.revisions_json || '[]'),
    submitted: !!row.submitted,
    submittedAt: row.submitted_at || undefined,
    submittedBy: row.submitted_by || undefined,
  };
}

export async function submitGroupWorkspaceWork(
  unitId: string
): Promise<{ success: boolean; error?: string }> {
  const db = await getDatabase();
  const currentUser = await getLocalSession();
  if (!currentUser) return { success: false, error: 'Sign in before submitting group work.' };
  await assertStudentUnitAccess(db, unitId);
  const group = await getCurrentUnitGroup(db, unitId, currentUser.id);
  if (!group) return { success: false, error: 'You are not assigned to a group for this unit.' };
  await ensureGroupWorkspace(db, unitId, group);
  const row = await db.getFirstAsync<any>(
    `SELECT * FROM group_workspaces_scoped WHERE group_id = ?`,
    group.id
  );
  const unit = await db.getFirstAsync<any>(
    `SELECT u.*, c.university FROM units u JOIN classes c ON c.id = u.class_id WHERE u.id = ?`,
    unitId
  );
  if (!row || !unit) return { success: false, error: 'Group workspace not found.' };

  if (row.submitted) return { success: false, error: 'This group has already submitted its work.' };
  if (!group.leaderUserId || group.leaderUserId !== currentUser.id) {
    return {
      success: false,
      error: `Only the Group Leader (${group.leaderName || row.leader_name}) can submit the final group work.`,
    };
  }

  const files: GroupWorkspace['files'] = JSON.parse(row.files_json || '[]');
  if (files.length === 0 && !String(row.shared_draft || '').trim()) {
    return {
      success: false,
      error: 'Add text or attach a document before submitting.',
    };
  }

  const now = new Date().toISOString();
  const idempotencyKey = `grp-sub:${group.id}`;
  const memberSnapshot = group.members;
  const memberUserIds = group.memberUserIds || [];
  if (memberUserIds.length === 0) {
    return { success: false, error: 'This group has no linked student accounts.' };
  }

  await withSerializedTransaction(db, async () => {
    await db.runAsync(
      `UPDATE group_workspaces_scoped
       SET submitted = 1, submitted_at = ?, submitted_by_user_id = ?, updated_at = ?
       WHERE group_id = ?`,
      now, currentUser.id, now, group.id
    );
    await db.runAsync(
      `INSERT OR IGNORE INTO submissions
        (id, assignment_id, assignment_title, unit_id, university, student_or_group_name,
         is_group, members_snapshot_json, members_snapshot_user_ids_json, submitter_user_id,
         submitted_at, content_note, document_name, file_uri, grading_mode,
         opened_by_lecturer, released, idempotency_key)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, 'shared', 0, 0, ?)`,
      Crypto.randomUUID(),
      `group-work:${group.id}`,
      `${group.name} Collaborative Work`,
      unit.id,
      unit.university,
      group.name,
      JSON.stringify(memberSnapshot),
      JSON.stringify(memberUserIds),
      currentUser.id,
      now,
      row.shared_draft || '',
      files[files.length - 1]?.name || null,
      files[files.length - 1]?.uri || null,
      idempotencyKey
    );
    const lecturers = await db.getAllAsync<{ lecturer_user_id: string }>(
      `SELECT lecturer_user_id FROM lecturer_invites
       WHERE unit_id = ? AND status = 'accepted' AND lecturer_user_id IS NOT NULL`,
      unitId
    );
    for (const lecturer of lecturers) {
      await db.runAsync(
        `INSERT INTO alerts
           (id, unit_id, recipient_user_id, title, body, created_at, read, type)
         VALUES (?, ?, ?, ?, ?, ?, 0, 'group')`,
        Crypto.randomUUID(), unit.id, lecturer.lecturer_user_id,
        `${group.name} Submitted (${unit.code})`,
        `${currentUser.name} submitted final group work.`, now
      );
    }
    await enqueueOutbox(db, {
      entityType: 'group_submission',
      entityId: group.id,
      operation: 'submit',
      idempotencyKey,
      payload: { unitId, groupId: group.id, userId: currentUser.id, filesCount: files.length },
    });
  });

  return { success: true };
}
