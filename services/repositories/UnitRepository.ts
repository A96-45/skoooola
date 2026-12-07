import * as Crypto from 'expo-crypto';
import { getDatabase, getLocalSession, withSerializedTransaction } from '../database/LocalDatabase';
import { enqueueOutbox } from '../sync/SyncQueue';
import {
  fetchCachedMyClassDetails,
  fetchMyClassDetails,
  hydrateClassDetail,
} from './ClassRepository';
import { assertLecturerUnitAccess, assertUnitAccess, getActiveAccount } from './access';
import { ensureGroupWorkspace, getCurrentUnitGroup } from './groupMembership';
import { IS_DEV_TESTING } from '../../config/env';
import { supabase } from '../supabaseClient';
import { syncUserNotifications } from '../NotificationSync';
import { syncRemoteUnitSubmissions } from './AssignmentRepository';
import { flushOutboxToSupabase } from '../sync/SupabaseSyncService';
import type {
  Assessment,
  Assignment,
  ClassDetail,
  ClassUnit,
  LecturerHomeSummary,
  LecturerInvite,
  LecturerUnitSummary,
  LessonStatus,
  SubmissionRecord,
  TodayLesson,
  Unit,
  UnitGroupSet,
  UnitResource,
} from '../types';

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

function formatRpcTime(value: string): string {
  return /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?$/.test(value)
    ? value.slice(0, 5)
    : value;
}

function getSubmissionDeadline(dueDate?: string | null, currentTime = Date.now()): {
  label: string;
  status: 'overdue' | 'soon' | 'upcoming' | 'none';
} {
  if (!dueDate) return { label: 'No deadline', status: 'none' };
  const dueAt = new Date(dueDate).getTime();
  if (Number.isNaN(dueAt)) return { label: 'Deadline unavailable', status: 'none' };
  const remaining = dueAt - currentTime;
  if (remaining < 0) {
    const daysLate = Math.floor(Math.abs(remaining) / 86400000);
    return {
      label: daysLate > 0 ? `Overdue by ${daysLate}d` : 'Overdue',
      status: 'overdue',
    };
  }
  const hoursLeft = Math.ceil(remaining / 3600000);
  if (hoursLeft < 24) return { label: `Due in ${hoursLeft}h`, status: 'soon' };
  const daysLeft = Math.ceil(hoursLeft / 24);
  return {
    label: `${daysLeft}d left`,
    status: daysLeft <= 3 ? 'soon' : 'upcoming',
  };
}

function mapAssignmentRow(r: any): Assignment {
  return {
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
  };
}

function mapAssessmentRow(r: any): Assessment {
  return {
    id: r.id,
    unitId: r.unit_id,
    unitCode: r.unit_code,
    unitName: r.unit_name,
    type: r.type,
    date: r.date || null,
    venue: r.venue || undefined,
    status: r.status,
  };
}

function mapSubmissionRow(r: any): SubmissionRecord {
  return {
    id: r.id,
    assignmentId: r.assignment_id,
    assignmentTitle: r.assignment_title,
    unitId: r.unit_id,
    university: r.university,
    studentOrGroupName: r.student_or_group_name,
    isGroup: !!r.is_group,
    membersSnapshot: JSON.parse(r.members_snapshot_json || '[]'),
    submittedAt: r.submitted_at,
    contentNote: r.content_note,
    documentName: r.document_name || undefined,
    fileUri: r.file_uri || undefined,
    gradingMode: r.grading_mode,
    openedByLecturer: !!r.opened_by_lecturer,
    grade: r.grade || undefined,
    feedback: r.feedback || undefined,
    released: !!r.released,
  };
}

export async function fetchStudentUnitWorkspace(
  unitId: string,
  cachedOnly = false,
): Promise<{
  unit: ClassUnit;
  className: string;
  university: string;
  assignments: Assignment[];
  assessments: Assessment[];
} | null> {
  const db = await getDatabase();
  const currentUser = await getLocalSession();
  if (!currentUser) return null;
  if (cachedOnly) {
    const cachedAccess = currentUser.role === 'student'
      ? await db.getFirstAsync<{ id: string }>(
          `SELECT ue.id FROM unit_enrollments ue
           JOIN class_members cm ON cm.id = ue.member_id
           WHERE ue.unit_id = ? AND cm.user_id = ?`,
          unitId,
          currentUser.id,
        )
      : await db.getFirstAsync<{ id: string }>(
          `SELECT id FROM units WHERE id = ? AND invite_status = 'accepted'`,
          unitId,
        );
    if (!cachedAccess) return null;
  } else {
    await assertUnitAccess(db, unitId);
  }
  const notificationSync = currentUser.role === 'student' && !cachedOnly
    ? syncUserNotifications(db, currentUser.id)
    : Promise.resolve();
  const submissionSync = currentUser.role === 'student' && !cachedOnly && !IS_DEV_TESTING
    ? flushOutboxToSupabase()
      .then(() => syncRemoteUnitSubmissions(unitId))
      .catch((error) => console.warn('Could not refresh your shared submission status:', error))
    : Promise.resolve();
  const uRow = await db.getFirstAsync<any>(`SELECT * FROM units WHERE id = ?`, unitId);
  if (!uRow) return null;

  // The live enrollment check above is authoritative. Hydrate only this unit
  // from SQLite so opening a unit does not repeat a full class sync.
  let cls = await hydrateClassDetail(uRow.class_id, { cachedOnly: true, unitId });
  if (!cls) return null;

  let unit = cls.units.find((u) => u.id === unitId);
  if (!unit) return null;

  if (currentUser.role === 'student' && unit.myGroupId) {
    const group = await getCurrentUnitGroup(db, unitId, currentUser.id);
    if (group) {
      await ensureGroupWorkspace(db, unitId, group);
      cls = await hydrateClassDetail(uRow.class_id, { cachedOnly: true, unitId });
      unit = cls?.units.find((candidate) => candidate.id === unitId);
    }
  }
  if (!cls || !unit) return null;

  const [aRows, submissions, exRows] = await Promise.all([
    notificationSync.then(() =>
      db.getAllAsync<any>(`SELECT * FROM assignments WHERE unit_id = ? ORDER BY due_date ASC`, unitId),
    ),
    submissionSync.then(() => db.getAllAsync<any>(`SELECT * FROM submissions WHERE unit_id = ? ORDER BY attempt_number DESC, submitted_at DESC`, unitId)),
    db.getAllAsync<any>(`SELECT * FROM assessments WHERE unit_id = ?`, unitId),
  ]);
  const submissionsForUser = currentUser.role === 'student'
    ? submissions.filter((submission) => {
        if (submission.submitter_user_id === currentUser.id) return true;
        const memberIds = JSON.parse(submission.members_snapshot_user_ids_json || '[]') as string[];
        return memberIds.includes(currentUser.id);
      })
    : [];
  const failedSubmissionSync = await db.getAllAsync<{ entity_id: string; last_error: string | null }>(
    `SELECT entity_id, last_error FROM sync_outbox
     WHERE entity_type = 'submission' AND status = 'failed'`,
  );
  const syncErrorBySubmission = new Map(failedSubmissionSync.map((row) => [row.entity_id, row.last_error || 'Could not sync this submission.']));
  const submissionByAssignment = new Map<string, any>();
  const attemptsByAssignment = new Map<string, number>();
  const historyByAssignment = new Map<string, NonNullable<Assignment['attemptHistory']>>();
  for (const submission of submissionsForUser) {
    const failed = syncErrorBySubmission.has(submission.id);
    if (!failed) {
      attemptsByAssignment.set(submission.assignment_id, (attemptsByAssignment.get(submission.assignment_id) || 0) + 1);
    }
    const history = historyByAssignment.get(submission.assignment_id) || [];
    const remoteFiles = JSON.parse(submission.remote_files_json || '[]') as Array<{ name: string; path: string }>;
    history.push({
      id: submission.id,
      attemptNumber: Number(submission.attempt_number) || 1,
      submittedAt: submission.submitted_at,
      pending: submission.sync_status !== 'submitted' || failed,
      late: !!submission.late_submission,
      grade: submission.released ? submission.grade || undefined : undefined,
      feedback: submission.released ? submission.feedback || undefined : undefined,
      files: remoteFiles.length
        ? remoteFiles.map((file) => ({ name: file.name, path: file.path }))
        : submission.file_uri ? [{ name: submission.document_name || 'Attachment', localUri: submission.file_uri }] : [],
    });
    historyByAssignment.set(submission.assignment_id, history);
    if (!submissionByAssignment.has(submission.assignment_id)) {
      submissionByAssignment.set(submission.assignment_id, submission);
    }
  }
  return {
    unit,
    className: cls.name,
    university: cls.university,
    assignments: aRows.map((row) => {
      const assignment = mapAssignmentRow(row);
      const result = submissionByAssignment.get(row.id);
      return {
        ...assignment,
        submitted: !!result && result.sync_status === 'submitted',
        submissionStatus: result
          ? (syncErrorBySubmission.has(result.id) ? 'failed' : result.sync_status)
          : undefined,
        submissionSyncError: result ? syncErrorBySubmission.get(result.id) : undefined,
        attemptsUsed: attemptsByAssignment.get(row.id) || 0,
        maxAttempts: Math.max(1, Number(row.max_attempts) || 1),
        lastSubmittedAt: result?.submitted_at,
        lateCutoffAt: row.late_cutoff_at || row.due_date,
        attemptHistory: historyByAssignment.get(row.id) || [],
        submissionNote: result?.content_note || undefined,
        submittedFiles: result?.document_name ? [result.document_name] : [],
        grade: result?.released ? result.grade || undefined : undefined,
        feedback: result?.released ? result.feedback || undefined : undefined,
      };
    }),
    assessments: exRows.map(mapAssessmentRow),
  };
}

export async function fetchCachedStudentUnitWorkspace(unitId: string): Promise<{
  unit: ClassUnit;
  className: string;
  university: string;
  assignments: Assignment[];
  assessments: Assessment[];
} | null> {
  return fetchStudentUnitWorkspace(unitId, true);
}

export async function toggleTopicProgress(unitId: string, topicId: string): Promise<void> {
  const db = await getDatabase();
  const account = await getActiveAccount(db);
  if (!account || account.role !== 'student') throw new Error('Sign in with a student account.');
  const enrollment = await db.getFirstAsync<{ id: string }>(
    `SELECT ue.id FROM unit_enrollments ue
     JOIN class_members cm ON cm.id = ue.member_id
     WHERE ue.unit_id = ? AND cm.user_id = ?`,
    unitId, account.id,
  );
  if (!enrollment) throw new Error('This saved student account is not enrolled in the unit.');
  const row = await db.getFirstAsync<any>(
    `SELECT progress FROM topics WHERE id = ? AND unit_id = ?`,
    topicId, unitId
  );
  if (!row) return;
  const order: ('not_started' | 'in_progress' | 'completed')[] = [
    'not_started',
    'in_progress',
    'completed',
  ];
  const next = order[(order.indexOf(row.progress) + 1) % order.length];
  await db.runAsync(`UPDATE topics SET progress = ? WHERE id = ?`, next, topicId);
}

export async function fetchUnits(): Promise<Unit[]> {
  const classes = await fetchMyClassDetails();
  return classes.flatMap((c) =>
    c.units.map((u) => ({
      id: u.id,
      title: u.title,
      code: u.code,
      description: u.description,
      lecturers: u.lecturers,
    }))
  );
}

export async function fetchLecturerHomeSummary(): Promise<LecturerHomeSummary> {
  const db = await getDatabase();
  const user = await getLocalSession();
  if (user) await syncUserNotifications(db, user.id);
  const [classes, liveInvites] = await Promise.all([
    fetchMyClassDetails(),
    !IS_DEV_TESTING ? fetchLecturerInvites().catch(() => null) : Promise.resolve(null),
  ]);
  return buildLecturerHomeSummary(classes, liveInvites?.length ?? null);
}

export async function fetchCachedLecturerHomeSummary(): Promise<LecturerHomeSummary | null> {
  const classes = await fetchCachedMyClassDetails();
  return classes ? buildLecturerHomeSummary(classes) : null;
}

async function buildLecturerHomeSummary(
  classes: ClassDetail[],
  prefetchedInviteCount?: number | null,
): Promise<LecturerHomeSummary> {
  const db = await getDatabase();
  const currentUser = await getLocalSession();
  const todayDay = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date().getDay()];
  const allLessons: TodayLesson[] = [];
  const todayLessons: TodayLesson[] = [];

  for (const cls of classes) {
    for (const u of cls.units) {
      if (u.inviteStatus !== 'accepted') continue;
      for (const l of u.lessons) {
        const mapped: TodayLesson = {
          id: l.id,
          unitId: u.id,
          unitCode: u.code,
          unitName: `${u.title} · ${cls.university}`,
          day: l.day,
          time: `${l.startTime}–${l.endTime}`,
          venue: l.venue,
          status: l.status,
          lecturer: u.lecturers[0] || currentUser?.name || '',
          onlineLink: l.onlineLink,
          statusNote: l.statusNote,
        };
        allLessons.push(mapped);
        if (l.day.toLowerCase().startsWith(todayDay.toLowerCase())) {
          todayLessons.push(mapped);
        }
      }
    }
  }

  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const dayAbbreviations = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const now = new Date();
  let upcomingLessons: TodayLesson[] = [];
  let upcomingDayLabel = 'Upcoming lessons';
  for (let offset = 0; offset < 7; offset += 1) {
    const date = new Date(now);
    date.setDate(now.getDate() + offset);
    const dayName = dayNames[date.getDay()];
    const dayLessons = allLessons
      .filter((lesson) => lesson.day.toLowerCase().startsWith(dayAbbreviations[date.getDay()].toLowerCase()))
      .sort((a, b) => a.time.localeCompare(b.time));
    if (dayLessons.length) {
      upcomingLessons = dayLessons;
      upcomingDayLabel = offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : dayName;
      break;
    }
  }
  const unconfirmedLessons = upcomingLessons.filter((l) => l.status === 'not_confirmed');
  const lecturerUnits = classes.flatMap((cls) =>
    cls.units
      .filter((unit) => unit.inviteStatus === 'accepted')
      .map((unit) => ({ unit, university: cls.university }))
  );
  const unitIds = lecturerUnits.map(({ unit }) => unit.id);
  const [pendingInv, unreadAl, assignmentRows, subRows] = await Promise.all([
    currentUser
      ? db.getFirstAsync<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM lecturer_invites li
         JOIN units u ON u.id = li.unit_id
         WHERE li.status = 'pending'
           AND (li.lecturer_user_id = ? OR
             (li.lecturer_user_id IS NULL AND lower(u.invited_email) = lower(?)))`,
        currentUser.id, currentUser.email
      )
      : Promise.resolve(null),
    db.getFirstAsync<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM alerts
       WHERE read = 0 AND recipient_user_id = ? AND type != 'invite'`,
      currentUser?.id || ''
    ),
    unitIds.length > 0
      ? db.getAllAsync<any>(
        `SELECT * FROM assignments WHERE unit_id IN (${unitIds.map(() => '?').join(', ')})
         ORDER BY due_date ASC`,
        ...unitIds
      )
      : Promise.resolve([]),
    unitIds.length > 0
      ? db.getAllAsync<any>(
        `SELECT * FROM submissions WHERE unit_id IN (${unitIds.map(() => '?').join(', ')})
         ORDER BY submitted_at DESC`,
        ...unitIds
      )
      : Promise.resolve([]),
  ]);
  const pendingInvitesCount = prefetchedInviteCount ?? pendingInv?.cnt ?? 0;
  const universityUnitSubmissionCards = lecturerUnits.flatMap(({ unit, university }) => {
    const unitAssignments = assignmentRows.filter((assignment) => assignment.unit_id === unit.id);
    const unitSubmissions = subRows.filter((submission) => submission.unit_id === unit.id);
    if (unitAssignments.length === 0 && unitSubmissions.length === 0) return [];

    const now = Date.now();
    const dueDates = unitAssignments
      .map((assignment) => new Date(assignment.due_date).getTime())
      .filter((timestamp) => Number.isFinite(timestamp));
    const nextDueDate =
      dueDates.filter((timestamp) => timestamp >= now).sort((a, b) => a - b)[0] ??
      dueDates.sort((a, b) => b - a)[0];
    const deadline = getSubmissionDeadline(
      nextDueDate === undefined ? undefined : new Date(nextDueDate).toISOString(),
      now
    );

    return [{
      id: `${university}::${unit.id}`,
      university,
      unitId: unit.id,
      unitCode: unit.code,
      unitName: unit.title,
      submissionCount: unitSubmissions.length,
      submissions: unitSubmissions.map((submission) => ({
        id: submission.id,
        assignmentTitle: submission.assignment_title,
        studentOrGroupName: submission.student_or_group_name,
        isGroup: !!submission.is_group,
        documentName: submission.document_name || undefined,
        contentNote: submission.content_note,
        released: !!submission.released,
      })),
      deadlineLabel: deadline.label,
      deadlineStatus: deadline.status,
    }];
  });

  return {
    greeting: formatGreeting(),
    date: formatDateLabel(),
    alertsCount: (unreadAl?.cnt ?? 0) + pendingInvitesCount,
    pendingInvitesCount,
    unconfirmedLessons,
    todayLessons,
    upcomingLessons,
    upcomingDayLabel,
    universityUnitSubmissionCards,
  };
}

export async function fetchLecturerUnits(): Promise<LecturerUnitSummary[]> {
  return buildLecturerUnits(await fetchMyClassDetails());
}

export async function fetchCachedLecturerUnits(): Promise<LecturerUnitSummary[] | null> {
  const classes = await fetchCachedMyClassDetails();
  return classes ? buildLecturerUnits(classes) : null;
}

async function buildLecturerUnits(classes: ClassDetail[]): Promise<LecturerUnitSummary[]> {
  const db = await getDatabase();
  const acceptedUnits: Array<{ cls: ClassDetail; u: ClassUnit }> = [];
  for (const cls of classes) {
    for (const u of cls.units) {
      if (u.inviteStatus === 'accepted') {
        acceptedUnits.push({ cls, u });
      }
    }
  }
  if (acceptedUnits.length === 0) return [];

  const unitIds = acceptedUnits.map(({ u }) => u.id);
  const placeholders = unitIds.map(() => '?').join(', ');
  const [pendingRows, assessmentRows] = await Promise.all([
    db.getAllAsync<{ unit_id: string; cnt: number }>(
      `SELECT unit_id, COUNT(*) AS cnt FROM submissions
       WHERE unit_id IN (${placeholders}) AND released = 0
       GROUP BY unit_id`,
      ...unitIds
    ),
    db.getAllAsync<any>(
      `SELECT * FROM assessments WHERE unit_id IN (${placeholders})`,
      ...unitIds
    ),
  ]);

  const pendingByUnit = new Map(pendingRows.map((r) => [r.unit_id, r.cnt]));
  const assessmentsByUnit = new Map<string, Assessment[]>();
  for (const row of assessmentRows) {
    const list = assessmentsByUnit.get(row.unit_id) || [];
    list.push(mapAssessmentRow(row));
    assessmentsByUnit.set(row.unit_id, list);
  }

  return acceptedUnits.map(({ cls, u }) => {
    const firstLesson = u.lessons[0];
    return {
      id: u.id,
      code: u.code,
      title: u.title,
      description: u.description,
      className: cls.name,
      university: cls.university,
      enrolledCount: u.enrolledCount,
      nextLesson: firstLesson
        ? `${firstLesson.day} · ${firstLesson.startTime}–${firstLesson.endTime} · ${firstLesson.venue}`
        : 'No lessons set',
      nextLessonStatus: firstLesson?.status || 'not_confirmed',
      pendingSubmissions: pendingByUnit.get(u.id) ?? 0,
      lessons: u.lessons,
      resources: u.resources,
      assessments: assessmentsByUnit.get(u.id) || [],
      topics: u.topics,
      unitAnnouncements: u.unitAnnouncements,
    };
  });
}

export async function fetchLecturerInvites(): Promise<LecturerInvite[]> {
  const db = await getDatabase();
  const account = await getActiveAccount(db);
  if (!account || account.role !== 'lecturer') return [];
  if (!IS_DEV_TESTING) {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user || authData.user.id !== account.id) {
      throw new Error('Your signed-in account could not be verified. Sign in again.');
    }
    const { data: invites, error: invitesError } = await supabase
      .from('class_unit_lecturer_invites')
      .select('id, class_unit_id, created_at, status')
      .eq('invited_email', account.email.trim().toLowerCase())
      .eq('status', 'pending')
      .order('created_at', { ascending: false });
    if (invitesError) throw new Error('Could not load lecturer invitations from the server.');
    if (!invites?.length) return [];
    const unitIds = [...new Set(invites.map((invite) => invite.class_unit_id))];
    const { data: units, error: unitsError } = await supabase
      .from('class_units')
      .select('id, class_id, code, title')
      .in('id', unitIds);
    if (unitsError) throw new Error('Could not load invited unit details.');
    const unitById = new Map((units || []).map((unit) => [unit.id, unit]));
    const classIds = [...new Set((units || []).map((unit) => unit.class_id))];
    const { data: classes, error: classesError } = classIds.length
      ? await supabase
          .from('classes')
          .select('id, name, university, rep_name')
          .in('id', classIds)
      : { data: [], error: null };
    if (classesError) throw new Error('Could not load invitation class details.');
    const classById = new Map((classes || []).map((classRow) => [classRow.id, classRow]));
    return invites.flatMap((invite) => {
      const unit = unitById.get(invite.class_unit_id);
      const classRow = unit ? classById.get(unit.class_id) : null;
      if (!unit || !classRow) return [];
      return [{
        id: invite.id,
        unitId: unit.id,
        unitCode: unit.code,
        unitTitle: unit.title,
        className: classRow.name,
        university: classRow.university,
        invitedBy: classRow.rep_name,
        invitedAt: invite.created_at,
        status: invite.status,
      }];
    });
  }
  const rows = await db.getAllAsync<any>(
    `SELECT li.* FROM lecturer_invites li
     JOIN units u ON u.id = li.unit_id
     WHERE li.status = 'pending'
       AND (li.lecturer_user_id = ? OR
         (li.lecturer_user_id IS NULL AND lower(u.invited_email) = lower(?)))
     ORDER BY li.invited_at DESC`,
    account.id, account.email
  );
  return rows.map((r) => ({
    id: r.id,
    unitId: r.unit_id,
    unitCode: r.unit_code,
    unitTitle: r.unit_title,
    className: r.class_name,
    university: r.university,
    invitedBy: r.invited_by,
    invitedAt: r.invited_at,
    status: r.status,
  }));
}

export async function respondToLecturerInvite(
  inviteId: string,
  accept: boolean
): Promise<void> {
  const db = await getDatabase();
  const account = await getActiveAccount(db);
  if (!account || account.role !== 'lecturer') throw new Error('Sign in with a lecturer account.');
  if (!IS_DEV_TESTING) {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user || authData.user.id !== account.id) {
      throw new Error('Your signed-in account could not be verified. Sign in again.');
    }
    const { data, error } = await supabase.rpc('respond_to_class_unit_invite', {
      p_invite_id: inviteId,
      p_accept: accept,
    });
    if (error || !data || typeof data !== 'object') {
      throw new Error(error?.message || 'Could not respond to the lecturer invitation.');
    }
    const response = data as Record<string, unknown>;
    if (response.status !== (accept ? 'accepted' : 'declined')) {
      throw new Error('The server did not confirm the invitation response.');
    }
    if (accept) await fetchMyClassDetails();
    return;
  }
  const inv = await db.getFirstAsync<any>(
    `SELECT li.*, u.invited_email FROM lecturer_invites li
     JOIN units u ON u.id = li.unit_id
     WHERE li.id = ? AND li.status = 'pending'
       AND (li.lecturer_user_id = ? OR
         (li.lecturer_user_id IS NULL AND lower(u.invited_email) = lower(?)))`,
    inviteId, account.id, account.email
  );
  if (!inv) throw new Error('This invitation is not addressed to the signed-in lecturer account.');

  const status = accept ? 'accepted' : 'declined';
  await withSerializedTransaction(db, async () => {
    const updated = await db.runAsync(
      `UPDATE lecturer_invites SET status = ?, lecturer_user_id = ?
       WHERE id = ? AND status = 'pending'
         AND (lecturer_user_id IS NULL OR lecturer_user_id = ?)`,
      status, account.id, inviteId, account.id
    );
    if (updated.changes !== 1) throw new Error('This invitation has already been processed.');

    const existingUnit = await db.getFirstAsync<any>(`SELECT * FROM units WHERE id = ?`, inv.unit_id);
    if (existingUnit) {
      const lecturers: string[] = JSON.parse(existingUnit.lecturers_json || '[]');
      if (accept && !lecturers.includes(account.name)) {
        lecturers.push(account.name);
      }
      await db.runAsync(
        `UPDATE units SET invite_status = ?, lecturers_json = ?, updated_at = ? WHERE id = ?`,
        status, JSON.stringify(lecturers), new Date().toISOString(), inv.unit_id
      );
    } else {
      throw new Error('The invited unit no longer exists.');
    }

    await enqueueOutbox(db, {
      entityType: 'lecturer_invite',
      entityId: inviteId,
      operation: 'update',
      payload: { inviteId, accept },
    });
  });
}

export async function fetchLecturerUnitById(unitId: string): Promise<LecturerUnitSummary | null> {
  const detail = await fetchLecturerUnitDetail(unitId);
  if (!detail) return null;
  const firstLesson = detail.unit.lessons[0];
  const pendingSubmissions = detail.submissions.filter((s) => !s.released).length;
  return {
    id: detail.unit.id,
    code: detail.unit.code,
    title: detail.unit.title,
    description: detail.unit.description,
    className: detail.className,
    university: detail.university,
    enrolledCount: detail.unit.enrolledCount,
    nextLesson: firstLesson
      ? `${firstLesson.day} · ${firstLesson.startTime}–${firstLesson.endTime} · ${firstLesson.venue}`
      : 'No lessons set',
    nextLessonStatus: firstLesson?.status || 'not_confirmed',
    pendingSubmissions,
    lessons: detail.unit.lessons,
    resources: detail.unit.resources,
    assessments: detail.assessments,
    topics: detail.unit.topics,
    unitAnnouncements: detail.unit.unitAnnouncements,
  };
}

export type LecturerUnitWorkspaceData = {
  unit: LecturerUnitSummary;
  groupSets: UnitGroupSet[];
  uniCapsules: Array<{
    university: string;
    assignments: Array<{ assignment: Assignment; submissions: SubmissionRecord[] }>;
  }>;
  roster: Array<{
    id: string;
    name: string;
    regNo: string;
    status: 'submitted' | 'graded' | 'pending';
  }>;
};

async function buildLecturerUnitWorkspaceFromDetail(
  db: Awaited<ReturnType<typeof getDatabase>>,
  unitId: string,
  detail: NonNullable<Awaited<ReturnType<typeof fetchLecturerUnitDetail>>>,
): Promise<LecturerUnitWorkspaceData> {
  const firstLesson = detail.unit.lessons[0];
  const pendingSubmissions = detail.submissions.filter((s) => !s.released).length;
  const summary: LecturerUnitSummary = {
    id: detail.unit.id,
    code: detail.unit.code,
    title: detail.unit.title,
    description: detail.unit.description,
    className: detail.className,
    university: detail.university,
    enrolledCount: detail.unit.enrolledCount,
    nextLesson: firstLesson
      ? `${firstLesson.day} · ${firstLesson.startTime}–${firstLesson.endTime} · ${firstLesson.venue}`
      : 'No lessons set',
    nextLessonStatus: firstLesson?.status || 'not_confirmed',
    pendingSubmissions,
    lessons: detail.unit.lessons,
    resources: detail.unit.resources,
    assessments: detail.assessments,
    topics: detail.unit.topics,
    unitAnnouncements: detail.unit.unitAnnouncements,
  };

  const assignMap: Record<string, Assignment> = {};
  for (const a of detail.assignments) {
    assignMap[a.id] = a;
  }

  const uniMap: Record<
    string,
    Record<string, { assignment: Assignment; submissions: SubmissionRecord[] }>
  > = {};
  for (const sub of detail.submissions) {
    if (!uniMap[sub.university]) uniMap[sub.university] = {};
    if (!uniMap[sub.university][sub.assignmentId]) {
      uniMap[sub.university][sub.assignmentId] = {
        assignment: assignMap[sub.assignmentId] || {
          id: sub.assignmentId,
          unitId: sub.unitId,
          unitCode: detail.unit.code,
          title: sub.assignmentTitle,
          type: sub.isGroup ? 'group' : 'individual',
          dueDate: sub.submittedAt,
          submitted: true,
        },
        submissions: [],
      };
    }
    uniMap[sub.university][sub.assignmentId].submissions.push(sub);
  }
  const uniCapsules = Object.entries(uniMap).map(([university, byAssign]) => ({
    university,
    assignments: Object.values(byAssign),
  }));

  const unitRow = await db.getFirstAsync<{ class_id: string }>(
    `SELECT class_id FROM units WHERE id = ?`,
    unitId
  );
  const [members, exclusions] = unitRow
    ? await Promise.all([
        db.getAllAsync<{ id: string; name: string; reg_no: string }>(
          `SELECT cm.id, cm.name, cm.reg_no
           FROM class_members cm
           JOIN unit_enrollments ue ON ue.member_id = cm.id
           WHERE cm.class_id = ? AND ue.unit_id = ?
           ORDER BY cm.name ASC`,
          unitRow.class_id,
          unitId,
        ),
        db.getAllAsync<{ member_id: string }>(
          `SELECT member_id FROM unit_exclusions WHERE unit_id = ?`,
          unitId
        ),
      ])
    : [[], []];
  const excludedSet = new Set(exclusions.map((e) => e.member_id));
  const roster = members
    .filter((m) => !excludedSet.has(m.id))
    .map((m) => {
      const match = detail.submissions.find((s) =>
        String(s.studentOrGroupName).toLowerCase().includes(String(m.name).toLowerCase())
      );
      const status: 'pending' | 'submitted' | 'graded' = match
        ? match.released
          ? 'graded'
          : 'submitted'
        : 'pending';
      return {
        id: m.id,
        name: m.name,
        regNo: m.reg_no,
        status,
      };
    });

  return {
    unit: summary,
    groupSets: detail.groupSets,
    uniCapsules,
    roster,
  };
}

export async function fetchCachedLecturerUnitWorkspace(
  unitId: string,
): Promise<LecturerUnitWorkspaceData | null> {
  const db = await getDatabase();
  await assertLecturerUnitAccess(db, unitId);
  const unitRow = await db.getFirstAsync<{ class_id: string }>(
    `SELECT class_id FROM units WHERE id = ?`,
    unitId
  );
  if (!unitRow) return null;
  const cls = await hydrateClassDetail(unitRow.class_id, { cachedOnly: true });
  const unit = cls?.units.find((u) => u.id === unitId);
  if (!cls || !unit) return null;

  const [aRows, exRows, gsRows, subRows] = await Promise.all([
    db.getAllAsync<any>(`SELECT * FROM assignments WHERE unit_id = ? ORDER BY due_date ASC`, unitId),
    db.getAllAsync<any>(`SELECT * FROM assessments WHERE unit_id = ?`, unitId),
    db.getAllAsync<any>(`SELECT * FROM unit_group_sets WHERE unit_id = ?`, unitId),
    db.getAllAsync<any>(`SELECT * FROM submissions WHERE unit_id = ? ORDER BY submitted_at DESC`, unitId),
  ]);

  return buildLecturerUnitWorkspaceFromDetail(db, unitId, {
    unit,
    className: cls.name,
    university: cls.university,
    assignments: aRows.map(mapAssignmentRow),
    assessments: exRows.map(mapAssessmentRow),
    groupSets: gsRows.map((g) => ({
      id: g.id,
      unitId: g.unit_id,
      name: g.name,
      published: !!g.published,
      groups: JSON.parse(g.groups_json || '[]'),
    })),
    submissions: subRows.map(mapSubmissionRow),
  });
}

export async function fetchLecturerUnitWorkspace(
  unitId: string,
): Promise<LecturerUnitWorkspaceData | null> {
  const db = await getDatabase();
  const detail = await fetchLecturerUnitDetail(unitId);
  if (!detail) return null;
  return buildLecturerUnitWorkspaceFromDetail(db, unitId, detail);
}

export async function fetchUnitGroupSets(unitId: string): Promise<UnitGroupSet[]> {
  const detail = await fetchLecturerUnitDetail(unitId);
  return detail?.groupSets || [];
}

export async function updateLessonStatusByLecturer(
  unitId: string,
  lessonId: string,
  status: LessonStatus,
  venue: string,
  note?: string
): Promise<boolean> {
  return confirmLecturerLesson(unitId, lessonId, {
    status,
    venue,
    statusNote: note,
  });
}

export async function fetchLecturerUnitDetail(unitId: string): Promise<{
  unit: ClassUnit;
  className: string;
  university: string;
  assignments: Assignment[];
  assessments: Assessment[];
  groupSets: UnitGroupSet[];
  submissions: SubmissionRecord[];
} | null> {
  const db = await getDatabase();
  await assertLecturerUnitAccess(db, unitId);
  if (!IS_DEV_TESTING) {
    try { await syncRemoteUnitSubmissions(unitId); } catch (error) {
      console.warn('Could not refresh shared submissions:', error);
    }
  }
  const ws = await fetchStudentUnitWorkspace(unitId, true);
  if (!ws) return null;

  const gsRows = await db.getAllAsync<any>(`SELECT * FROM unit_group_sets WHERE unit_id = ?`, unitId);
  const subRows = await db.getAllAsync<any>(
    `SELECT * FROM submissions WHERE unit_id = ? AND sync_status = 'submitted' ORDER BY submitted_at DESC`,
    unitId
  );

  const groupSets: UnitGroupSet[] = gsRows.map((g) => ({
    id: g.id,
    unitId: g.unit_id,
    name: g.name,
    published: !!g.published,
    groups: JSON.parse(g.groups_json || '[]'),
  }));

  return {
    unit: ws.unit,
    className: ws.className,
    university: ws.university,
    assignments: ws.assignments,
    assessments: ws.assessments,
    groupSets,
    submissions: subRows.map(mapSubmissionRow),
  };
}

export async function addLecturerPdfResource(
  unitId: string,
  fileName: string,
  fileUri?: string,
  category: UnitResource['category'] = 'Notes',
  providedMimeType?: string | null,
  providedFileSize?: number | null,
): Promise<string> {
  const db = await getDatabase();
  const lecturer = await assertLecturerUnitAccess(db, unitId);
  if (!fileUri) throw new Error('Select a document before uploading.');

  const allowedMimeTypes = new Set([
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'image/jpeg',
    'image/png',
  ]);
  const extension = fileName.split('.').pop()?.toLowerCase();
  const mimeByExtension: Record<string, string> = {
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
  };
  const mimeType = providedMimeType && allowedMimeTypes.has(providedMimeType)
    ? providedMimeType
    : mimeByExtension[extension || ''];
  if (!mimeType) throw new Error('Choose a PDF, Word, PowerPoint, JPG, or PNG file.');
  if (providedFileSize && providedFileSize > 20 * 1024 * 1024) {
    throw new Error('Documents must be 20 MB or smaller.');
  }

  const response = await fetch(fileUri);
  if (!response.ok) throw new Error('Could not read the selected document. Please select it again.');
  const file = await response.arrayBuffer();
  const fileSizeBytes = file.byteLength > 0 ? file.byteLength : providedFileSize || 0;
  if (!fileSizeBytes || fileSizeBytes <= 0) throw new Error('The selected document is empty.');
  if (fileSizeBytes > 20 * 1024 * 1024) throw new Error('Documents must be 20 MB or smaller.');

  const today = new Date().toISOString().slice(0, 10);
  const resourceId = Crypto.randomUUID();
  const storagePath = `${unitId}/${resourceId}`;
  const { error: uploadError } = await supabase.storage
    .from('unit-resources')
    .upload(storagePath, file, { contentType: mimeType, upsert: false });
  if (uploadError) {
    throw new Error(uploadError.message || 'The document upload failed.');
  }

  const { error: metadataError } = await supabase.from('class_unit_resources').insert({
    id: resourceId,
    class_unit_id: unitId,
    title: fileName,
    file_name: fileName,
    file_size_bytes: fileSizeBytes,
    mime_type: mimeType,
    category,
    storage_path: storagePath,
    uploaded_by: lecturer.id,
  });
  if (metadataError) {
    await supabase.storage.from('unit-resources').remove([storagePath]);
    throw new Error(metadataError.message || 'The document uploaded, but its resource record could not be saved.');
  }

  try {
    await db.runAsync(
      `INSERT INTO unit_resources
         (id, unit_id, title, file_name, file_size, file_uri, category, uploaded_at,
          storage_path, mime_type, file_size_bytes)
       VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`,
      resourceId,
      unitId,
      fileName,
      fileName,
      `${Math.max(1, Math.round(fileSizeBytes / 1024))} KB`,
      category,
      today,
      storagePath,
      mimeType,
      fileSizeBytes,
    );
  } catch {
    // The server copy is authoritative; the next sync can refill the local cache.
  }
  return resourceId;
}

export async function createUnitResourceSignedUrl(resourceId: string): Promise<string> {
  const db = await getDatabase();
  const resource = await db.getFirstAsync<{ unit_id: string; storage_path: string | null }>(
    `SELECT unit_id, storage_path FROM unit_resources WHERE id = ?`,
    resourceId,
  );
  if (!resource?.storage_path) throw new Error('This resource is not available in private storage.');
  await assertUnitAccess(db, resource.unit_id);
  const { data, error } = await supabase.storage
    .from('unit-resources')
    .createSignedUrl(resource.storage_path, 60);
  if (error || !data?.signedUrl) throw new Error(error?.message || 'Could not open this resource.');
  return data.signedUrl;
}

export async function addLecturerTopic(
  unitId: string,
  title: string,
  description: string
): Promise<void> {
  const db = await getDatabase();
  await assertLecturerUnitAccess(db, unitId);
  const maxRow = await db.getFirstAsync<{ m: number }>(
    `SELECT COALESCE(MAX(sort_order), -1) AS m FROM topics WHERE unit_id = ?`,
    unitId
  );
  const topicId = Crypto.randomUUID();
  const sortOrder = (maxRow?.m ?? -1) + 1;
  if (!IS_DEV_TESTING) {
    const { error } = await supabase.from('class_unit_topics').insert({
      id: topicId, class_unit_id: unitId, title: title.trim(),
      description: description.trim(), sort_order: sortOrder,
    });
    if (error) throw new Error(error.message || 'Could not publish this topic to the class.');
  }
  await db.runAsync(
    `INSERT INTO topics (id, unit_id, title, description, progress, sort_order) VALUES (?, ?, ?, ?, 'not_started', ?)`,
    topicId, unitId, title.trim(), description.trim(), sortOrder
  );
}

export async function moveLecturerTopic(
  unitId: string,
  topicId: string,
  direction: 'up' | 'down'
): Promise<void> {
  const db = await getDatabase();
  await assertLecturerUnitAccess(db, unitId);
  const rows = await db.getAllAsync<any>(
    `SELECT id, sort_order FROM topics WHERE unit_id = ? ORDER BY sort_order ASC`,
    unitId
  );
  const idx = rows.findIndex((r) => r.id === topicId);
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (idx < 0 || swapIdx < 0 || swapIdx >= rows.length) return;

  if (!IS_DEV_TESTING) {
    const updates = [
      { id: rows[idx].id, sort_order: swapIdx },
      { id: rows[swapIdx].id, sort_order: idx },
    ];
    for (const update of updates) {
      const { error } = await supabase.from('class_unit_topics')
        .update({ sort_order: update.sort_order, updated_at: new Date().toISOString() })
        .eq('id', update.id).eq('class_unit_id', unitId);
      if (error) throw new Error(error.message || 'Could not save the topic order.');
    }
  }
  await withSerializedTransaction(db, async () => {
    await db.runAsync(`UPDATE topics SET sort_order = ? WHERE id = ?`, swapIdx, rows[idx].id);
    await db.runAsync(`UPDATE topics SET sort_order = ? WHERE id = ?`, idx, rows[swapIdx].id);
  });
}

export async function updateLecturerLesson(
  unitId: string,
  lessonId: string,
  updates: {
    day?: string;
    startTime?: string;
    endTime?: string;
    venue?: string;
    status?: LessonStatus;
    onlineLink?: string;
    statusNote?: string;
  }
): Promise<boolean> {
  const db = await getDatabase();
  const account = await assertLecturerUnitAccess(db, unitId);
  const lesson = await db.getFirstAsync<any>(
    `SELECT * FROM lessons WHERE id = ? AND unit_id = ?`,
    lessonId, unitId
  );
  const unit = await db.getFirstAsync<any>(`SELECT code FROM units WHERE id = ?`, unitId);
  if (!lesson || !unit) throw new Error('Lesson not found in this unit.');

  if (!IS_DEV_TESTING) {
    const nextDay = updates.day ?? lesson.day;
    const nextStartTime = updates.startTime ?? lesson.start_time;
    const nextEndTime = updates.endTime ?? lesson.end_time;
    const nextVenue = updates.venue ?? lesson.venue;
    const nextStatus = updates.status ?? lesson.status;
    const nextOnlineLink = updates.onlineLink !== undefined ? updates.onlineLink : lesson.online_link;
    const nextStatusNote = updates.statusNote !== undefined ? updates.statusNote : lesson.status_note;
    const rpcStartTime = formatRpcTime(nextStartTime);
    const rpcEndTime = formatRpcTime(nextEndTime);
    const { error } = await supabase.rpc('update_class_unit_lesson', {
      p_class_unit_id: unitId,
      p_lesson_id: lessonId,
      p_day: nextDay,
      p_start_time: rpcStartTime,
      p_end_time: rpcEndTime,
      p_venue: nextVenue,
      p_status: nextStatus,
      p_online_link: nextOnlineLink || null,
      p_status_note: nextStatusNote || null,
    });
    if (error) throw new Error(error.message || 'Could not update the lesson on the server.');
    try {
      await db.runAsync(
        `UPDATE lessons
         SET day = ?, start_time = ?, end_time = ?, venue = ?, status = ?,
             online_link = ?, status_note = ?, updated_at = ?
         WHERE id = ? AND unit_id = ?`,
        nextDay,
        nextStartTime,
        nextEndTime,
        nextVenue.trim(),
        nextStatus,
        nextOnlineLink?.trim() || null,
        nextStatusNote?.trim() || null,
        new Date().toISOString(),
        lessonId,
        unitId,
      );
      return true;
    } catch (cacheError) {
      console.error(
        'The server saved the lesson, but the local lesson cache could not be updated:',
        cacheError,
      );
      return false;
    }
  }

  const now = new Date().toISOString();
  await withSerializedTransaction(db, async () => {
    await db.runAsync(
      `UPDATE lessons SET day = ?, start_time = ?, end_time = ?, venue = ?, status = ?, online_link = ?, status_note = ?, updated_at = ?
       WHERE id = ? AND unit_id = ?`,
      updates.day ?? lesson.day,
      updates.startTime ?? lesson.start_time,
      updates.endTime ?? lesson.end_time,
      updates.venue ?? lesson.venue,
      updates.status ?? lesson.status,
      updates.onlineLink !== undefined ? updates.onlineLink : lesson.online_link,
      updates.statusNote !== undefined ? updates.statusNote : lesson.status_note,
      now,
      lessonId,
      unitId
    );
    await db.runAsync(
      `INSERT INTO lesson_history (id, unit_id, unit_code, lesson_id, changed_by, change_summary, changed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      Crypto.randomUUID(), unitId, unit.code, lessonId, account.name,
      `Updated ${updates.day ?? lesson.day} ${updates.startTime ?? lesson.start_time} (${(updates.status ?? lesson.status).toUpperCase()})`,
      now
    );
  });
  return true;
}

export async function confirmLecturerLesson(
  unitId: string,
  lessonId: string,
  payload: {
    status: LessonStatus;
    venue: string;
    onlineLink?: string;
    statusNote?: string;
  }
): Promise<boolean> {
  const cacheUpdated = await updateLecturerLesson(unitId, lessonId, payload);
  if (!IS_DEV_TESTING) return cacheUpdated;
  const db = await getDatabase();
  await assertLecturerUnitAccess(db, unitId);
  const unit = await db.getFirstAsync<any>(`SELECT code FROM units WHERE id = ?`, unitId);
  if (!unit) throw new Error('Unit not found.');
  const now = new Date().toISOString();
  const recipients = await db.getAllAsync<{ user_id: string }>(
    `SELECT cm.user_id FROM unit_enrollments ue
     JOIN class_members cm ON cm.id = ue.member_id
     WHERE ue.unit_id = ? AND cm.user_id IS NOT NULL`,
    unitId
  );
  for (const recipient of recipients) {
    await db.runAsync(
      `INSERT INTO alerts
         (id, unit_id, recipient_user_id, title, body, created_at, read, type)
       VALUES (?, ?, ?, ?, ?, ?, 0, 'lesson_change')`,
      Crypto.randomUUID(), unitId, recipient.user_id,
      `${unit.code} Status Updated`,
      `Lesson set to ${payload.status.replace('_', ' ').toUpperCase()} · ${payload.venue}`,
      now
    );
  }
  return cacheUpdated;
}

export async function postLecturerUnitAnnouncement(
  unitId: string,
  title: string,
  body: string
): Promise<void> {
  const db = await getDatabase();
  const account = await assertLecturerUnitAccess(db, unitId);
  const unit = await db.getFirstAsync<any>(`SELECT code FROM units WHERE id = ?`, unitId);
  if (!unit) throw new Error('Unit not found.');
  if (!IS_DEV_TESTING) {
    const { error } = await supabase.rpc('post_class_unit_announcement', {
      p_class_unit_id: unitId,
      p_title: title.trim(),
      p_body: body.trim(),
    });
    if (error) throw new Error(error.message || 'Could not post the unit announcement.');
    await fetchMyClassDetails();
    return;
  }
  const now = new Date().toISOString();
  const id = Crypto.randomUUID();

  await withSerializedTransaction(db, async () => {
    await db.runAsync(
      `INSERT INTO unit_announcements (id, unit_id, title, body, author, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      id, unitId, title.trim(), body.trim(), account.name, now
    );
    const recipients = await db.getAllAsync<{ user_id: string }>(
      `SELECT cm.user_id FROM unit_enrollments ue
       JOIN class_members cm ON cm.id = ue.member_id
       WHERE ue.unit_id = ? AND cm.user_id IS NOT NULL`,
      unitId
    );
    for (const recipient of recipients) {
      await db.runAsync(
        `INSERT INTO alerts
           (id, unit_id, recipient_user_id, title, body, created_at, read, type)
         VALUES (?, ?, ?, ?, ?, ?, 0, 'announcement')`,
        Crypto.randomUUID(), unitId, recipient.user_id,
        `${unit.code}: ${title.trim()}`, body.trim(), now
      );
    }
  });
}

export async function setLecturerAssessmentDate(
  unitId: string,
  type: Assessment['type'],
  date: string,
  venue: string
): Promise<void> {
  const db = await getDatabase();
  await assertLecturerUnitAccess(db, unitId);
  const unit = await db.getFirstAsync<any>(`SELECT code, title FROM units WHERE id = ?`, unitId);
  if (!unit) throw new Error('Unit not found.');
  const existing = await db.getFirstAsync<any>(
    `SELECT id FROM assessments WHERE unit_id = ? AND type = ?`,
    unitId, type
  );
  const now = new Date().toISOString();
  let assessmentId = existing?.id || Crypto.randomUUID();
  if (!IS_DEV_TESTING) {
    const { data: remoteAssessment, error } = await supabase
      .from('class_unit_assessments')
      .upsert({
        id: assessmentId, class_unit_id: unitId, assessment_type: type,
        scheduled_at: date, venue: venue.trim(), updated_at: now,
      }, { onConflict: 'class_unit_id,assessment_type' })
      .select('id')
      .single();
    if (error || !remoteAssessment) {
      throw new Error(error?.message || 'Could not publish this assessment schedule.');
    }
    assessmentId = remoteAssessment.id;
  }
  if (existing) {
    await db.runAsync(
      `UPDATE assessments SET date = ?, venue = ?, status = 'upcoming' WHERE id = ?`,
      date, venue, existing.id
    );
  } else {
    await db.runAsync(
      `INSERT INTO assessments (id, unit_id, unit_code, unit_name, type, date, venue, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'upcoming')`,
      assessmentId, unitId, unit.code, unit.title, type, date, venue
    );
  }
  const recipients = await db.getAllAsync<{ user_id: string }>(
    `SELECT cm.user_id FROM unit_enrollments ue
     JOIN class_members cm ON cm.id = ue.member_id
     WHERE ue.unit_id = ? AND cm.user_id IS NOT NULL`,
    unitId
  );
  for (const recipient of recipients) {
    await db.runAsync(
      `INSERT INTO alerts
         (id, unit_id, recipient_user_id, title, body, created_at, read, type)
       VALUES (?, ?, ?, ?, ?, ?, 0, 'assessment')`,
      Crypto.randomUUID(), unitId, recipient.user_id,
      `${unit.code} ${type} scheduled`,
      `${type} date and venue have been updated.`, now
    );
  }
  await enqueueOutbox(db, {
    entityType: 'assessment',
    entityId: assessmentId,
    operation: 'schedule',
    idempotencyKey: `assessment:${assessmentId}:${date}:${venue}`,
    payload: {
      unitId,
      assessmentId,
      title: `${unit.code} ${type} scheduled`,
      body: `${new Date(date).toLocaleString()} · ${venue || 'Venue not set'}`,
    },
  });
  if (!IS_DEV_TESTING) {
    const { error } = await supabase.rpc('publish_unit_work_notification', {
      p_class_unit_id: unitId,
      p_event: 'assessment',
      p_entity_id: assessmentId,
      p_title: `${unit.code} ${type} scheduled`,
      p_body: `${new Date(date).toLocaleString()} · ${venue || 'Venue not set'}`,
      p_recipient_user_ids: [],
    });
    if (error) console.warn('Could not publish assessment alert:', error.message);
  }
}

export async function upsertLecturerAssessment(
  unitId: string,
  type: Assessment['type'],
  daysFromNow: number,
  venue: string,
  _status?: string
): Promise<void> {
  const isoDate = new Date(Date.now() + daysFromNow * 86400 * 1000).toISOString();
  await setLecturerAssessmentDate(unitId, type, isoDate, venue);
}

export const addLecturerUnitAnnouncement = postLecturerUnitAnnouncement;
