import * as Crypto from 'expo-crypto';
import { getDatabase, getLocalSession } from '../database/LocalDatabase';
import { enqueueOutbox } from '../sync/SyncQueue';
import { fetchMyClassDetails, hydrateClassDetail } from './ClassRepository';
import { assertLecturerUnitAccess, assertUnitAccess, getActiveAccount } from './access';
import { ensureGroupWorkspace, getCurrentUnitGroup } from './groupMembership';
import type {
  Assessment,
  Assignment,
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

export async function fetchStudentUnitWorkspace(unitId: string): Promise<{
  unit: ClassUnit;
  className: string;
  university: string;
  assignments: Assignment[];
  assessments: Assessment[];
} | null> {
  const db = await getDatabase();
  const currentUser = await getLocalSession();
  if (!currentUser) return null;
  await assertUnitAccess(db, unitId);
  const uRow = await db.getFirstAsync<any>(`SELECT * FROM units WHERE id = ?`, unitId);
  if (!uRow) return null;

  let cls = await hydrateClassDetail(uRow.class_id);
  if (!cls) return null;

  let unit = cls.units.find((u) => u.id === unitId);
  if (!unit) return null;

  if (currentUser.role === 'student' && unit.myGroupId) {
    const group = await getCurrentUnitGroup(db, unitId, currentUser.id);
    if (group) {
      await ensureGroupWorkspace(db, unitId, group);
      cls = await hydrateClassDetail(uRow.class_id);
      unit = cls?.units.find((candidate) => candidate.id === unitId);
    }
  }
  if (!cls || !unit) return null;

  const aRows = await db.getAllAsync<any>(
    `SELECT * FROM assignments WHERE unit_id = ? ORDER BY due_date ASC`,
    unitId
  );
  const submissions = await db.getAllAsync<any>(
    `SELECT * FROM submissions WHERE unit_id = ? ORDER BY submitted_at DESC`,
    unitId
  );
  const submissionsForUser = currentUser.role === 'student'
    ? submissions.filter((submission) => {
        if (submission.submitter_user_id === currentUser.id) return true;
        const memberIds = JSON.parse(submission.members_snapshot_user_ids_json || '[]') as string[];
        return memberIds.includes(currentUser.id);
      })
    : [];
  const submissionByAssignment = new Map<string, any>();
  for (const submission of submissionsForUser) {
    if (!submissionByAssignment.has(submission.assignment_id)) {
      submissionByAssignment.set(submission.assignment_id, submission);
    }
  }
  const exRows = await db.getAllAsync<any>(`SELECT * FROM assessments WHERE unit_id = ?`, unitId);

  return {
    unit,
    className: cls.name,
    university: cls.university,
    assignments: aRows.map((row) => {
      const assignment = mapAssignmentRow(row);
      const result = submissionByAssignment.get(row.id);
      return {
        ...assignment,
        submitted: !!result,
        submissionNote: result?.content_note || undefined,
        submittedFiles: result?.document_name ? [result.document_name] : [],
        grade: result?.released ? result.grade || undefined : undefined,
        feedback: result?.released ? result.feedback || undefined : undefined,
      };
    }),
    assessments: exRows.map(mapAssessmentRow),
  };
}

export async function toggleTopicProgress(unitId: string, topicId: string): Promise<void> {
  const db = await getDatabase();
  const account = await getActiveAccount(db);
  if (!account || account.role !== 'student') throw new Error('Sign in with a student account.');
  await assertUnitAccess(db, unitId);
  const row = await db.getFirstAsync<any>(
    `SELECT progress FROM topics WHERE id = ? AND unit_id = ?`,
    topicId, unitId
  );
  if (!row) return;
  const order: Array<'not_started' | 'in_progress' | 'completed'> = [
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
  const currentUser = await getLocalSession();
  const classes = await fetchMyClassDetails();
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

  const unconfirmedLessons = todayLessons.filter((l) => l.status === 'not_confirmed');
  const pendingInv = currentUser
    ? await db.getFirstAsync<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM lecturer_invites li
         JOIN units u ON u.id = li.unit_id
         WHERE li.status = 'pending'
           AND (li.lecturer_user_id = ? OR
             (li.lecturer_user_id IS NULL AND lower(u.invited_email) = lower(?)))`,
        currentUser.id, currentUser.email
      )
    : null;
  const unreadAl = await db.getFirstAsync<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM alerts
     WHERE read = 0 AND recipient_user_id = ?`,
    currentUser?.id || ''
  );

  const lecturerUnits = classes.flatMap((cls) =>
    cls.units
      .filter((unit) => unit.inviteStatus === 'accepted')
      .map((unit) => ({ unit, university: cls.university }))
  );
  const unitIds = lecturerUnits.map(({ unit }) => unit.id);
  const assignmentRows = unitIds.length > 0
    ? await db.getAllAsync<any>(
        `SELECT * FROM assignments WHERE unit_id IN (${unitIds.map(() => '?').join(', ')})
         ORDER BY due_date ASC`,
        ...unitIds
      )
    : [];
  const subRows = unitIds.length > 0
    ? await db.getAllAsync<any>(
        `SELECT * FROM submissions WHERE unit_id IN (${unitIds.map(() => '?').join(', ')})
         ORDER BY submitted_at DESC`,
        ...unitIds
      )
    : [];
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
    alertsCount: unreadAl?.cnt ?? 0,
    pendingInvitesCount: pendingInv?.cnt ?? 0,
    unconfirmedLessons,
    todayLessons,
    universityUnitSubmissionCards,
  };
}

export async function fetchLecturerUnits(): Promise<LecturerUnitSummary[]> {
  const db = await getDatabase();
  const classes = await fetchMyClassDetails();
  const list: LecturerUnitSummary[] = [];

  for (const cls of classes) {
    for (const u of cls.units) {
      if (u.inviteStatus !== 'accepted') continue;
      const firstLesson = u.lessons[0];
      const pendingRow = await db.getFirstAsync<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM submissions WHERE unit_id = ? AND released = 0`,
        u.id
      );
      const exRows = await db.getAllAsync<any>(`SELECT * FROM assessments WHERE unit_id = ?`, u.id);
      list.push({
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
        pendingSubmissions: pendingRow?.cnt ?? 0,
        lessons: u.lessons,
        resources: u.resources,
        assessments: exRows.map(mapAssessmentRow),
        topics: u.topics,
        unitAnnouncements: u.unitAnnouncements,
      });
    }
  }
  return list;
}

export async function fetchLecturerInvites(): Promise<LecturerInvite[]> {
  const db = await getDatabase();
  const account = await getActiveAccount(db);
  if (!account || account.role !== 'lecturer') return [];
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
  await db.withTransactionAsync(async () => {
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
): Promise<void> {
  await confirmLecturerLesson(unitId, lessonId, {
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
  const ws = await fetchStudentUnitWorkspace(unitId);
  if (!ws) return null;

  const gsRows = await db.getAllAsync<any>(`SELECT * FROM unit_group_sets WHERE unit_id = ?`, unitId);
  const subRows = await db.getAllAsync<any>(
    `SELECT * FROM submissions WHERE unit_id = ? ORDER BY submitted_at DESC`,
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
  fileSize?: string,
  fileUri?: string,
  category?: UnitResource['category']
): Promise<void> {
  const db = await getDatabase();
  await assertLecturerUnitAccess(db, unitId);
  const unit = await db.getFirstAsync<any>(`SELECT code FROM units WHERE id = ?`, unitId);
  if (!unit) throw new Error('Unit not found.');

  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO unit_resources (id, unit_id, title, file_name, file_size, file_uri, category, uploaded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      Crypto.randomUUID(), unitId, fileName, fileName, fileSize || null, fileUri || null,
      category || 'Notes', today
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
         VALUES (?, ?, ?, ?, ?, ?, 0, 'resource')`,
        Crypto.randomUUID(), unitId, recipient.user_id,
        `New Notes in ${unit.code}`, `Uploaded ${fileName}`, now
      );
    }

    await enqueueOutbox(db, {
      entityType: 'unit_resource',
      entityId: unitId,
      operation: 'create',
      payload: { unitId, fileName },
    });
  });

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
  await db.runAsync(
    `INSERT INTO topics (id, unit_id, title, description, progress, sort_order) VALUES (?, ?, ?, ?, 'not_started', ?)`,
    Crypto.randomUUID(), unitId, title.trim(), description.trim(), (maxRow?.m ?? -1) + 1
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

  await db.withTransactionAsync(async () => {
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
): Promise<void> {
  const db = await getDatabase();
  const account = await assertLecturerUnitAccess(db, unitId);
  const lesson = await db.getFirstAsync<any>(
    `SELECT * FROM lessons WHERE id = ? AND unit_id = ?`,
    lessonId, unitId
  );
  const unit = await db.getFirstAsync<any>(`SELECT code FROM units WHERE id = ?`, unitId);
  if (!lesson || !unit) throw new Error('Lesson not found in this unit.');

  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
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
): Promise<void> {
  await updateLecturerLesson(unitId, lessonId, payload);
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
  const now = new Date().toISOString();
  const id = Crypto.randomUUID();

  await db.withTransactionAsync(async () => {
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
  if (existing) {
    await db.runAsync(
      `UPDATE assessments SET date = ?, venue = ?, status = 'upcoming' WHERE id = ?`,
      date, venue, existing.id
    );
  } else {
    await db.runAsync(
      `INSERT INTO assessments (id, unit_id, unit_code, unit_name, type, date, venue, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'upcoming')`,
      Crypto.randomUUID(), unitId, unit.code, unit.title, type, date, venue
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
       VALUES (?, ?, ?, ?, ?, ?, 0, 'assignment')`,
      Crypto.randomUUID(), unitId, recipient.user_id,
      `${unit.code} ${type} scheduled`,
      `${type} date and venue have been updated.`, now
    );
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
