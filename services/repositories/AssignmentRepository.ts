import * as Crypto from 'expo-crypto';
import { getDatabase, getLocalSession } from '../database/LocalDatabase';
import { enqueueOutbox } from '../sync/SyncQueue';
import { fetchMyClassDetails } from './ClassRepository';
import { assertLecturerUnitAccess, assertStudentUnitAccess } from './access';
import { ensureGroupWorkspace, getCurrentUnitGroup } from './groupMembership';
import type {
  Assignment,
  GroupWorkspace,
  HomeSummary,
  SubmissionRecord,
  StudentResult,
  TodayLesson,
  UnitGroupSet,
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

export async function fetchHomeSummary(): Promise<HomeSummary> {
  const db = await getDatabase();
  const currentUser = await getLocalSession();
  const classes = await fetchMyClassDetails();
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
         WHERE s.unit_id IN (${placeholders})
         ORDER BY s.submitted_at DESC`,
        ...unitIds
      )
    : [];
  const belongsToCurrentUser = (row: any) => {
    if (!currentUser) return false;
    if (row.submitter_user_id === currentUser.id) return true;
    const memberIds = JSON.parse(row.members_snapshot_user_ids_json || '[]') as string[];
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
        taskDocs: JSON.parse(r.task_docs_json || '[]'),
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

export async function submitStudentAssignment(
  assignmentId: string,
  note: string,
  files: Array<{ name: string; uri?: string }> = []
): Promise<void> {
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
  const idempotencyKey = `sub:${assignmentId}:${group?.id || currentUser.id}`;
  const fileNames = files.map((f) => f.name);
  const now = new Date().toISOString();

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT OR IGNORE INTO submissions
        (id, assignment_id, assignment_title, unit_id, university, student_or_group_name,
         is_group, members_snapshot_json, members_snapshot_user_ids_json, submitter_user_id,
         submitted_at, content_note, document_name, file_uri, grading_mode,
         opened_by_lecturer, released, idempotency_key)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)`,
      Crypto.randomUUID(),
      a.id,
      a.title,
      a.unit_id,
      unit.university,
      studentOrGroupName,
      a.type === 'group' ? 1 : 0,
      JSON.stringify(memberSnapshot),
      JSON.stringify(memberUserIds),
      currentUser.id,
      now,
      note.trim(),
      fileNames[0] || null,
      files[0]?.uri || null,
      a.type === 'group' ? 'shared' : 'individual',
      idempotencyKey
    );

    await enqueueOutbox(db, {
      entityType: 'submission',
      entityId: assignmentId,
      operation: 'submit',
      idempotencyKey,
      status: 'pending',
      payload: { assignmentId, userId: currentUser.id, note: note.trim(), files: fileNames },
    });
    const lecturerRows = await db.getAllAsync<{ lecturer_user_id: string }>(
      `SELECT lecturer_user_id FROM lecturer_invites
       WHERE unit_id = ? AND status = 'accepted' AND lecturer_user_id IS NOT NULL`,
      a.unit_id
    );
    for (const lecturer of lecturerRows) {
      await db.runAsync(
        `INSERT INTO alerts
           (id, unit_id, recipient_user_id, title, body, created_at, read, type)
         VALUES (?, ?, ?, ?, ?, ?, 0, 'assignment')`,
        Crypto.randomUUID(), a.unit_id, lecturer.lecturer_user_id,
        `Submission received: ${a.title}`,
        `${studentOrGroupName} submitted work.`, now
      );
    }
  });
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
    `SELECT * FROM submissions WHERE unit_id = ? ORDER BY submitted_at DESC`,
    unitId
  );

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
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE submissions SET grade = ?, feedback = ?, grading_mode = ?, released = 1, opened_by_lecturer = 1 WHERE id = ?`,
      grade, feedback, effectiveGradingMode, submissionId
    );
    for (const recipient of recipients) {
      await db.runAsync(
        `INSERT INTO alerts (id, unit_id, title, body, created_at, read, type, recipient_user_id)
         VALUES (?, ?, ?, ?, ?, 0, 'assignment', ?)`,
        Crypto.randomUUID(),
        sub.unit_id,
        `Grade released: ${sub.assignment_title}`,
        `Your result is ${grade}${feedback ? ` · ${feedback}` : ''}`,
        now,
        recipient
      );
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
  groupSize?: number;
  taskDocNames?: string[];
  taskDocs?: Array<{ name: string; uri?: string }>;
}): Promise<void> {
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

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO assignments (id, unit_id, unit_code, title, instructions, task_docs_json, type, due_date, submitted)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      assignmentId, unitId, unit.code, input.title.trim(), input.instructions.trim(),
      JSON.stringify(taskDocs), input.type, dueDate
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
    await enqueueOutbox(db, {
      entityType: 'assignment',
      entityId: assignmentId,
      operation: 'create',
      payload: { assignmentId, unitId, lecturerUserId: currentUser.id },
    });
  });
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

  await db.withTransactionAsync(async () => {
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
  await db.withTransactionAsync(async () => {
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

  await db.withTransactionAsync(async () => {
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
