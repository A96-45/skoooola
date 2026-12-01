import * as Crypto from 'expo-crypto';
import { getDatabase } from '../database/LocalDatabase';
import { enqueueOutbox } from '../sync/SyncQueue';
import { getCurrentUnitGroup } from './groupMembership';
import { IS_DEV_TESTING } from '../../config/env';
import type {
  ClassDetail,
  ClassMember,
  ClassSummary,
  ClassUnit,
  GroupWorkspace,
  LessonHistoryEntry,
  UnitAnnouncement,
  UnitResource,
  UnitTopic,
  WeeklyLesson,
} from '../types';

function randomJoinCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export async function hydrateClassDetail(classId: string): Promise<ClassDetail | null> {
  const db = await getDatabase();
  const session = await db.getFirstAsync<{ user_id: string; role: string }>(
    `SELECT u.id AS user_id, u.role
     FROM app_session s JOIN users u ON u.id = s.user_id
     WHERE s.id = 1`
  );
  const c = await db.getFirstAsync<any>(
    `SELECT * FROM classes WHERE id = ? AND deleted_at IS NULL`,
    classId
  );
  if (!c || !session) return null;

  const isRep = session.role === 'student' && c.is_rep && c.rep_user_id === session.user_id;
  const member = session.role === 'student'
    ? await db.getFirstAsync<{ id: string }>(
        `SELECT id FROM class_members WHERE class_id = ? AND user_id = ?`,
        classId, session.user_id
      )
    : null;
  const acceptedLecturerUnit = session.role === 'lecturer'
    ? await db.getFirstAsync<{ id: string }>(
        `SELECT u.id FROM units u
         JOIN lecturer_invites li ON li.unit_id = u.id
         WHERE u.class_id = ? AND li.lecturer_user_id = ? AND li.status = 'accepted'
         LIMIT 1`,
        classId, session.user_id
      )
    : null;
  if (!isRep && !member && !acceptedLecturerUnit) return null;

  const memberRows = session.role === 'lecturer'
    ? await db.getAllAsync<any>(
        `SELECT DISTINCT cm.* FROM class_members cm
         JOIN unit_enrollments ue ON ue.member_id = cm.id
         JOIN units u ON u.id = ue.unit_id
         JOIN lecturer_invites li ON li.unit_id = u.id
         WHERE u.class_id = ? AND li.lecturer_user_id = ? AND li.status = 'accepted'
         ORDER BY cm.joined_at ASC`,
        classId, session.user_id
      )
    : await db.getAllAsync<any>(
        `SELECT * FROM class_members WHERE class_id = ? ORDER BY joined_at ASC`,
        classId
      );
  const exclusionRows = await db.getAllAsync<any>(
    `SELECT ue.member_id, ue.unit_id FROM unit_exclusions ue
     JOIN class_members cm ON cm.id = ue.member_id
     WHERE cm.class_id = ?`,
    classId
  );
  const exclusionsByMember: Record<string, string[]> = {};
  for (const ex of exclusionRows) {
    if (!exclusionsByMember[ex.member_id]) exclusionsByMember[ex.member_id] = [];
    exclusionsByMember[ex.member_id].push(ex.unit_id);
  }

  const members: ClassMember[] = memberRows.map((m) => ({
    id: m.id,
    name: m.name,
    regNo: m.reg_no,
    joinedAt: m.joined_at,
    excludedUnitIds: exclusionsByMember[m.id] || [],
  }));

  const annRows = session.role === 'lecturer'
    ? []
    : await db.getAllAsync<any>(
        `SELECT * FROM class_announcements WHERE class_id = ? ORDER BY created_at DESC`,
        classId
      );

  const unitRows = session.role === 'lecturer'
    ? await db.getAllAsync<any>(
        `SELECT DISTINCT u.* FROM units u
         JOIN lecturer_invites li ON li.unit_id = u.id
         WHERE u.class_id = ? AND li.lecturer_user_id = ? AND li.status = 'accepted'
         ORDER BY u.created_at ASC`,
        classId, session.user_id
      )
    : isRep
    ? await db.getAllAsync<any>(
        `SELECT * FROM units WHERE class_id = ? ORDER BY created_at ASC`,
        classId
      )
    : await db.getAllAsync<any>(
        `SELECT u.* FROM units u
         JOIN unit_enrollments ue ON ue.unit_id = u.id
         WHERE u.class_id = ? AND ue.member_id = ?
         ORDER BY u.created_at ASC`,
        classId, member!.id
      );

  const units: ClassUnit[] = [];
  for (const u of unitRows) {
    const lessonRows = await db.getAllAsync<any>(
      `SELECT * FROM lessons WHERE unit_id = ?`,
      u.id
    );
    const topicRows = await db.getAllAsync<any>(
      `SELECT * FROM topics WHERE unit_id = ? ORDER BY sort_order ASC`,
      u.id
    );
    const resRows = await db.getAllAsync<any>(
      `SELECT * FROM unit_resources WHERE unit_id = ? ORDER BY uploaded_at DESC`,
      u.id
    );
    const uAnnRows = await db.getAllAsync<any>(
      `SELECT * FROM unit_announcements WHERE unit_id = ? ORDER BY created_at DESC`,
      u.id
    );
    const currentGroup = session.role === 'student'
      ? await getCurrentUnitGroup(db, u.id, session.user_id)
      : null;
    const gwRow = currentGroup
      ? await db.getFirstAsync<any>(
          `SELECT gw.*, submitted_user.name AS submitted_by
           FROM group_workspaces_scoped gw
           LEFT JOIN users submitted_user ON submitted_user.id = gw.submitted_by_user_id
           WHERE gw.group_id = ?`,
          currentGroup.id
        )
      : null;

    const lessons: WeeklyLesson[] = lessonRows.map((l) => ({
      id: l.id,
      day: l.day,
      startTime: l.start_time,
      endTime: l.end_time,
      venue: l.venue,
      status: l.status,
      onlineLink: l.online_link || undefined,
      statusNote: l.status_note || undefined,
    }));

    const topics: UnitTopic[] = topicRows.map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      progress: t.progress,
    }));

    const resources: UnitResource[] = resRows.map((r) => ({
      id: r.id,
      title: r.title,
      fileName: r.file_name || undefined,
      fileSize: r.file_size || undefined,
      fileUri: r.file_uri || undefined,
      category: r.category,
      year: r.year || undefined,
      uploadedAt: r.uploaded_at,
    }));

    const unitAnnouncements: UnitAnnouncement[] = uAnnRows.map((a) => ({
      id: a.id,
      title: a.title,
      body: a.body,
      author: a.author,
      createdAt: a.created_at,
    }));

    let groupWorkspace: GroupWorkspace | undefined;
    if (gwRow) {
      groupWorkspace = {
        leaderName: gwRow.leader_name,
        leaderUserId: gwRow.leader_user_id || undefined,
        sharedDraft: gwRow.shared_draft,
        files: JSON.parse(gwRow.files_json || '[]'),
        revisions: JSON.parse(gwRow.revisions_json || '[]'),
        submitted: !!gwRow.submitted,
        submittedAt: gwRow.submitted_at || undefined,
        submittedBy: gwRow.submitted_by || undefined,
      };
    }

    units.push({
      id: u.id,
      code: u.code,
      title: u.title,
      description: u.description,
      lecturers: JSON.parse(u.lecturers_json || '[]'),
      inviteStatus: u.invite_status,
      invitedEmail: u.invited_email || undefined,
      enrolledCount: u.enrolled_count,
      lessons,
      myGroupName: currentGroup?.name,
      myGroupId: currentGroup?.id,
      myGroupMembers: currentGroup?.members || [],
      myGroupMemberUserIds: currentGroup?.memberUserIds || [],
      myGroupLeaderUserId: currentGroup?.leaderUserId,
      myGroupTask: currentGroup?.task,
      groupWorkspace,
      topics,
      resources,
      unitAnnouncements,
    });
  }

  return {
    id: c.id,
    name: c.name,
    joinCode: isRep ? c.join_code : '',
    university: c.university,
    programme: c.programme,
    year: c.year,
    semester: c.semester,
    repName: c.rep_name,
    isRep,
    memberCount: memberRows.length,
    units,
    members,
    announcements: annRows.map((a) => ({
      id: a.id,
      title: a.title,
      body: a.body,
      author: a.author,
      createdAt: a.created_at,
    })),
  };
}

export async function fetchMyClassDetails(): Promise<ClassDetail[]> {
  const db = await getDatabase();
  const session = await db.getFirstAsync<{ user_id: string; role: string }>(
    `SELECT u.id AS user_id, u.role
     FROM app_session s JOIN users u ON u.id = s.user_id
     WHERE s.id = 1`
  );
  if (!session) return [];
  const rows = session.role === 'lecturer'
    ? await db.getAllAsync<{ id: string }>(
        `SELECT DISTINCT c.id FROM classes c
         JOIN units u ON u.class_id = c.id
         JOIN lecturer_invites li ON li.unit_id = u.id
         WHERE li.lecturer_user_id = ? AND li.status = 'accepted'
           AND c.deleted_at IS NULL
         ORDER BY c.created_at DESC`,
        session.user_id
      )
    : await db.getAllAsync<{ id: string }>(
        `SELECT DISTINCT c.id FROM classes c
         LEFT JOIN class_members cm ON cm.class_id = c.id AND cm.user_id = ?
         WHERE (cm.id IS NOT NULL OR c.rep_user_id = ?)
           AND c.deleted_at IS NULL
         ORDER BY c.created_at DESC`,
        session.user_id, session.user_id
      );
  const list: ClassDetail[] = [];
  for (const r of rows) {
    const hydrated = await hydrateClassDetail(r.id);
    if (hydrated) list.push(hydrated);
  }
  return list;
}

export async function fetchMyClasses(): Promise<ClassSummary[]> {
  const details = await fetchMyClassDetails();
  return details.map((c) => ({
    id: c.id,
    name: c.name,
    code: c.joinCode,
    year: c.year,
    semester: c.semester,
    repName: c.repName,
    memberCount: c.memberCount,
    units: c.units.map((u) => ({
      id: u.id,
      code: u.code,
      title: u.title,
      lecturer: u.lecturers[0] || '',
    })),
  }));
}

export async function fetchClassDetail(classId: string): Promise<ClassDetail> {
  const found = await hydrateClassDetail(classId);
  if (found) return found;
  throw new Error('Class not found or the current account has no access.');
}

export const fetchClassDetails = fetchClassDetail;

export async function rotateClassJoinCode(classId: string): Promise<string> {
  const db = await getDatabase();
  const session = await db.getFirstAsync<{ user_id: string }>(
    `SELECT user_id FROM app_session WHERE id = 1`
  );
  const authorized = await db.getFirstAsync<{ id: string }>(
    `SELECT id FROM classes WHERE id = ? AND is_rep = 1 AND rep_user_id = ? AND deleted_at IS NULL`,
    classId, session?.user_id || ''
  );
  if (!authorized) throw new Error('Only this class’s Rep can rotate its join code.');
  const nextCode = randomJoinCode();
  await db.runAsync(
    `UPDATE classes SET join_code = ?, updated_at = ? WHERE id = ?`,
    nextCode, new Date().toISOString(), classId
  );
  return nextCode;
}

export async function joinClassByCode(code: string): Promise<{
  success: boolean;
  classDetail?: ClassDetail;
  error?: string;
}> {
  const normalized = code.trim().toUpperCase();
  if (!normalized) return { success: false, error: 'Please enter a class code.' };

  const db = await getDatabase();
  const session = await db.getFirstAsync<{ user_id: string; role: string; name: string }>(
    `SELECT u.id AS user_id, u.role, u.name
     FROM app_session s JOIN users u ON u.id = s.user_id
     WHERE s.id = 1`
  );
  if (!session || session.role !== 'student') {
    return { success: false, error: 'Sign in with a student account to join a class.' };
  }
  const row = await db.getFirstAsync<any>(
    `SELECT * FROM classes WHERE UPPER(join_code) = ? AND deleted_at IS NULL`,
    normalized
  );

  if (!row) {
    return { success: false, error: 'Class code is invalid, expired, or revoked.' };
  }
  const existingMembership = await db.getFirstAsync<{ id: string }>(
    `SELECT id FROM class_members WHERE class_id = ? AND user_id = ?`,
    row.id, session.user_id
  );
  if (existingMembership) {
    const detail = await hydrateClassDetail(row.id);
    return { success: true, classDetail: detail || undefined };
  }

  const memberId = Crypto.randomUUID();
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO class_members (id, class_id, name, reg_no, role, joined_at, user_id)
       VALUES (?, ?, ?, '', 'student', ?, ?)`,
      memberId, row.id, session.name, now.slice(0, 10), session.user_id
    );
    const units = await db.getAllAsync<{ id: string }>(
      `SELECT u.id FROM units u
       WHERE u.class_id = ?
         AND NOT EXISTS (
           SELECT 1 FROM unit_exclusions ex WHERE ex.unit_id = u.id AND ex.member_id = ?
         )`,
      row.id, memberId
    );
    for (const unit of units) {
      await db.runAsync(
        `INSERT INTO unit_enrollments (id, unit_id, member_id) VALUES (?, ?, ?)`,
        Crypto.randomUUID(), unit.id, memberId
      );
      await db.runAsync(
        `UPDATE units SET enrolled_count = (
           SELECT COUNT(*) FROM unit_enrollments WHERE unit_id = ?
         ) WHERE id = ?`,
        unit.id, unit.id
      );
    }
    await db.runAsync(
      `UPDATE classes SET member_count = (
         SELECT COUNT(*) FROM class_members WHERE class_id = ?
       ), updated_at = ? WHERE id = ?`,
      row.id, now, row.id
    );
    if (row.rep_user_id && row.rep_user_id !== session.user_id) {
      await db.runAsync(
        `INSERT INTO alerts
           (id, recipient_user_id, title, body, created_at, read, type)
         VALUES (?, ?, ?, ?, ?, 0, 'system')`,
        Crypto.randomUUID(), row.rep_user_id, 'New class member',
        `${session.name} joined ${row.name}.`, now
      );
    }
    await enqueueOutbox(db, {
      entityType: 'class_membership',
      entityId: memberId,
      operation: 'create',
      payload: { classId: row.id, userId: session.user_id },
    });
  });

  const detail = await hydrateClassDetail(row.id);
  return { success: true, classDetail: detail || undefined };
}

export async function claimRepGrant(input: {
  devCode: string;
  courseName: string;
  university: string;
  year: string;
  semester: string;
  repName?: string;
}): Promise<{ success: boolean; classDetail?: ClassDetail; error?: string }> {
  if (!IS_DEV_TESTING) {
    return { success: false, error: 'Class Rep activation requires server authorization in production.' };
  }
  const code = input.devCode.trim().toUpperCase();
  if (!input.courseName.trim()) {
    return { success: false, error: 'Course name is required.' };
  }
  if (!input.university.trim()) {
    return { success: false, error: 'University name is required.' };
  }
  if (!input.year.trim() || !input.semester.trim()) {
    return { success: false, error: 'Academic year and semester are required.' };
  }

  const db = await getDatabase();
  const session = await db.getFirstAsync<{ user_id: string; role: string; name: string }>(
    `SELECT u.id AS user_id, u.role, u.name
     FROM app_session s JOIN users u ON u.id = s.user_id
     WHERE s.id = 1`
  );
  if (!session || session.role !== 'student') {
    return { success: false, error: 'Sign in with a student account to activate Class Rep access.' };
  }
  const token = await db.getFirstAsync<any>(
    `SELECT * FROM rep_grant_tokens WHERE code = ?`,
    code
  );
  if (!token) {
    return { success: false, error: 'Invalid Class Rep activation code.' };
  }
  if (token.consumed_at) {
    return {
      success: false,
      error: 'This activation code has already been used. Each Rep code can only be claimed once.',
    };
  }

  const classId = Crypto.randomUUID();
  const memberId = Crypto.randomUUID();
  const course = input.courseName.trim();
  const yr = input.year.trim();
  const repName = input.repName?.trim() || session.name;
  const joinCode = randomJoinCode();
  const now = new Date().toISOString();

  await db.withTransactionAsync(async () => {
    const tokenUse = await db.runAsync(
      `UPDATE rep_grant_tokens SET consumed_by = ?, consumed_at = ?
       WHERE code = ? AND consumed_at IS NULL`,
      session.user_id, now, code
    );
    if (tokenUse.changes !== 1) {
      throw new Error('This Class Rep activation code has already been used.');
    }
    await db.runAsync(
      `INSERT INTO classes (id, name, join_code, university, programme, year, semester, rep_name, is_rep, is_joined, member_count, rep_user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 1, ?)`,
      classId, `${course} · ${yr}`, joinCode, input.university.trim(), course, yr,
      input.semester.trim(), repName,
      session.user_id
    );
    await db.runAsync(
      `INSERT INTO class_members (id, class_id, name, reg_no, role, joined_at, user_id)
       VALUES (?, ?, ?, '', 'rep', ?, ?)`,
      memberId, classId, repName, now.slice(0, 10), session.user_id
    );
    await enqueueOutbox(db, {
      entityType: 'class',
      entityId: classId,
      operation: 'create',
      payload: { classId, course, year: yr, joinCode },
    });
  });

  const detail = await hydrateClassDetail(classId);
  return { success: true, classDetail: detail || undefined };
}

export async function createClassWithRepCode(input: {
  repCode: string;
  name: string;
  programme: string;
  year: string;
  semester: string;
  university: string;
}): Promise<{ success: boolean; classDetail?: ClassDetail; error?: string }> {
  return claimRepGrant({
    devCode: input.repCode,
    courseName: input.programme || input.name,
    university: input.university,
    year: input.year,
    semester: input.semester,
  });
}

export async function addUnitWithScheduleAndInvite(
  classId: string,
  input: {
    code: string;
    title: string;
    description?: string;
    day: string;
    startTime: string;
    endTime: string;
    venue: string;
    lecturerEmail?: string;
  }
): Promise<{ success: boolean; clashWarning?: string; error?: string }> {
  if (!input.code.trim() || !input.title.trim()) {
    return { success: false, error: 'Unit code and title are required.' };
  }

  const db = await getDatabase();
  const cls = await hydrateClassDetail(classId);
  if (!cls || !cls.isRep) {
    return { success: false, error: 'Only this class’s Rep can add a unit.' };
  }
  const hasDay = !!input.day.trim();
  const hasStart = !!input.startTime.trim();
  const hasEnd = !!input.endTime.trim();
  const hasVenue = !!input.venue.trim();
  if ((hasDay || hasStart || hasEnd || hasVenue) && !(hasDay && hasStart && hasEnd && hasVenue)) {
    return { success: false, error: 'Enter the day, start time, end time, and venue to add a lesson.' };
  }

  let clashWarning: string | undefined;
  for (const u of cls.units) {
    for (const l of u.lessons) {
      if (l.day === input.day && l.startTime === input.startTime) {
        clashWarning = `Schedule overlap with ${u.code} (${l.day} ${l.startTime}–${l.endTime} in ${l.venue}).`;
      }
    }
  }

  const unitId = Crypto.randomUUID();
  const lessonId = Crypto.randomUUID();
  const lecturerEmail = input.lecturerEmail?.trim().toLowerCase() || '';
  const hasInvite = !!lecturerEmail;
  const code = input.code.trim().toUpperCase();
  const title = input.title.trim();
  const now = new Date().toISOString();

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO units (id, class_id, code, title, description, lecturers_json, invite_status, invited_email, enrolled_count)
       VALUES (?, ?, ?, ?, ?, '[]', ?, ?, ?)`,
      unitId, classId, code, title, input.description?.trim() || '',
      hasInvite ? 'pending' : 'unassigned', hasInvite ? lecturerEmail : null,
      cls.memberCount
    );

    const enrolledMembers = await db.getAllAsync<{ id: string }>(
      `SELECT cm.id FROM class_members cm
       WHERE cm.class_id = ?
         AND NOT EXISTS (
           SELECT 1 FROM unit_exclusions ex WHERE ex.member_id = cm.id AND ex.unit_id = ?
         )`,
      classId, unitId
    );
    for (const member of enrolledMembers) {
      await db.runAsync(
        `INSERT INTO unit_enrollments (id, unit_id, member_id) VALUES (?, ?, ?)`,
        Crypto.randomUUID(), unitId, member.id
      );
    }
    await db.runAsync(
      `UPDATE units SET enrolled_count = (
         SELECT COUNT(*) FROM unit_enrollments WHERE unit_id = ?
       ) WHERE id = ?`,
      unitId, unitId
    );

    if (hasDay && hasStart && hasEnd && hasVenue) {
      await db.runAsync(
        `INSERT INTO lessons (id, unit_id, day, start_time, end_time, venue, status)
         VALUES (?, ?, ?, ?, ?, ?, 'not_confirmed')`,
        lessonId, unitId, input.day.trim(), input.startTime.trim(),
        input.endTime.trim(), input.venue.trim()
      );
      await db.runAsync(
        `INSERT INTO lesson_history (id, unit_id, unit_code, lesson_id, changed_by, change_summary, changed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        Crypto.randomUUID(), unitId, code, lessonId, cls.repName,
        `Added ${input.day.trim()} ${input.startTime.trim()}–${input.endTime.trim()} in ${input.venue.trim()}`,
        now
      );
    }

    if (hasInvite) {
      await db.runAsync(
        `INSERT INTO lecturer_invites (id, unit_id, unit_code, unit_title, class_name, university, invited_by, invited_at, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
        Crypto.randomUUID(), unitId, code, title, cls.name, cls.university, cls.repName, now
      );
    }

    await enqueueOutbox(db, {
      entityType: 'unit',
      entityId: unitId,
      operation: 'create',
      payload: { classId, unitId, code, title },
    });
  });

  return { success: true, clashWarning };
}

export async function toggleMemberUnitExclusion(
  classId: string,
  memberId: string,
  unitId: string
): Promise<void> {
  const db = await getDatabase();
  const session = await db.getFirstAsync<{ user_id: string }>(
    `SELECT user_id FROM app_session WHERE id = 1`
  );
  const authorized = await db.getFirstAsync<{ id: string }>(
    `SELECT id FROM classes WHERE id = ? AND is_rep = 1 AND rep_user_id = ?`,
    classId, session?.user_id || ''
  );
  const validTarget = await db.getFirstAsync<{ id: string }>(
    `SELECT cm.id FROM class_members cm
     JOIN units u ON u.class_id = cm.class_id
     WHERE cm.id = ? AND cm.class_id = ? AND u.id = ?`,
    memberId, classId, unitId
  );
  if (!authorized || !validTarget) {
    throw new Error('Only this class’s Rep can change unit enrollment for one of its members.');
  }
  const exists = await db.getFirstAsync<any>(
    `SELECT 1 FROM unit_exclusions WHERE member_id = ? AND unit_id = ?`,
    memberId, unitId
  );
  if (exists) {
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `DELETE FROM unit_exclusions WHERE member_id = ? AND unit_id = ?`,
        memberId, unitId
      );
      await db.runAsync(
        `INSERT OR IGNORE INTO unit_enrollments (id, unit_id, member_id) VALUES (?, ?, ?)`,
        Crypto.randomUUID(), unitId, memberId
      );
    });
  } else {
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO unit_exclusions (member_id, unit_id) VALUES (?, ?)`,
        memberId, unitId
      );
      await db.runAsync(
        `DELETE FROM unit_enrollments WHERE member_id = ? AND unit_id = ?`,
        memberId, unitId
      );
    });
  }
  await db.runAsync(
    `UPDATE units SET enrolled_count = (
       SELECT COUNT(*) FROM unit_enrollments WHERE unit_id = ?
     ) WHERE id = ?`,
    unitId, unitId
  );
  await enqueueOutbox(db, {
    entityType: 'unit_exclusion',
    entityId: `${memberId}:${unitId}`,
    operation: 'update',
    payload: { classId, memberId, unitId, excluded: !exists },
  });
}

export const toggleUnitExclusion = toggleMemberUnitExclusion;

export async function removeClassMember(classId: string, memberId: string): Promise<void> {
  const db = await getDatabase();
  const session = await db.getFirstAsync<{ user_id: string }>(
    `SELECT user_id FROM app_session WHERE id = 1`
  );
  const authorized = await db.getFirstAsync<{ id: string }>(
    `SELECT id FROM classes WHERE id = ? AND is_rep = 1 AND rep_user_id = ?`,
    classId, session?.user_id || ''
  );
  if (!authorized) throw new Error('Only this class’s Rep can remove members.');
  const target = await db.getFirstAsync<{ user_id: string | null }>(
    `SELECT user_id FROM class_members WHERE id = ? AND class_id = ?`,
    memberId, classId
  );
  if (!target) throw new Error('Class member not found.');
  if (target.user_id === session?.user_id) {
    throw new Error('The active Class Rep cannot remove their own membership.');
  }
  await db.withTransactionAsync(async () => {
    await db.runAsync(`DELETE FROM class_members WHERE id = ? AND class_id = ?`, memberId, classId);
    await db.runAsync(
      `UPDATE classes SET member_count = (
         SELECT COUNT(*) FROM class_members WHERE class_id = ?
       ), updated_at = ? WHERE id = ?`,
      classId, new Date().toISOString(), classId
    );
  });
}

export async function postClassAnnouncement(
  classId: string,
  title: string,
  body: string
): Promise<void> {
  const db = await getDatabase();
  const session = await db.getFirstAsync<{ user_id: string; name: string }>(
    `SELECT u.id AS user_id, u.name FROM app_session s JOIN users u ON u.id = s.user_id WHERE s.id = 1`
  );
  const cls = await db.getFirstAsync<any>(
    `SELECT rep_name FROM classes
     WHERE id = ? AND is_rep = 1 AND rep_user_id = ?`,
    classId, session?.user_id || ''
  );
  if (!session || !cls) throw new Error('Only this class’s Rep can post an announcement.');
  const now = new Date().toISOString();
  const id = Crypto.randomUUID();

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO class_announcements (id, class_id, title, body, author, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      id, classId, title.trim(), body.trim(), session.name || cls.rep_name, now
    );
    const recipients = await db.getAllAsync<{ user_id: string }>(
      `SELECT user_id FROM class_members
       WHERE class_id = ? AND user_id IS NOT NULL AND user_id != ?`,
      classId, session.user_id
    );
    for (const recipient of recipients) {
      await db.runAsync(
        `INSERT INTO alerts
           (id, recipient_user_id, title, body, created_at, read, type)
         VALUES (?, ?, ?, ?, ?, 0, 'announcement')`,
        Crypto.randomUUID(), recipient.user_id, title.trim(), body.trim(), now
      );
    }
  });
}

export async function promoteClassYear(
  classId: string
): Promise<{ success: boolean; newYear?: string; error?: string }> {
  const db = await getDatabase();
  const session = await db.getFirstAsync<{ user_id: string }>(
    `SELECT user_id FROM app_session WHERE id = 1`
  );
  const cls = await db.getFirstAsync<any>(
    `SELECT year FROM classes WHERE id = ? AND is_rep = 1 AND rep_user_id = ?`,
    classId, session?.user_id || ''
  );
  if (!cls) return { success: false, error: 'Only the Class Rep can promote the class.' };
  const match = String(cls.year).match(/(\d+)/);
  const num = match ? parseInt(match[1], 10) : 1;
  const newYear = `Year ${num + 1}`;
  await db.runAsync(
    `UPDATE classes SET year = ?, updated_at = ? WHERE id = ?`,
    newYear, new Date().toISOString(), classId
  );
  return { success: true, newYear };
}

export async function redeemRepHandoverCode(
  classId: string,
  handoverCode: string
): Promise<{ success: boolean; error?: string }> {
  if (!IS_DEV_TESTING) {
    return { success: false, error: 'Rep handover requires server authorization in production.' };
  }
  const db = await getDatabase();
  const session = await db.getFirstAsync<{ user_id: string; role: string; name: string }>(
    `SELECT u.id AS user_id, u.role, u.name
     FROM app_session s JOIN users u ON u.id = s.user_id
     WHERE s.id = 1`
  );
  if (!session || session.role !== 'student') {
    return { success: false, error: 'Sign in with a student account to claim Class Rep authority.' };
  }
  const code = handoverCode.trim().toUpperCase();
  const member = await db.getFirstAsync<{ id: string }>(
    `SELECT id FROM class_members WHERE class_id = ? AND user_id = ?`,
    classId, session.user_id
  );
  if (!member) return { success: false, error: 'Join this class before accepting Rep handover.' };
  const token = await db.getFirstAsync<{ code: string; issued_by_user_id: string }>(
    `SELECT code, issued_by_user_id FROM rep_handover_tokens
     WHERE code = ? AND class_id = ? AND consumed_at IS NULL`,
    code, classId
  );
  if (!token) return { success: false, error: 'Invalid or already-used handover code.' };

  await db.withTransactionAsync(async () => {
    const consumed = await db.runAsync(
      `UPDATE rep_handover_tokens
       SET consumed_by_user_id = ?, consumed_at = ?
       WHERE code = ? AND class_id = ? AND consumed_at IS NULL`,
      session.user_id, new Date().toISOString(), token.code, classId
    );
    if (consumed.changes !== 1) throw new Error('This handover code has already been used.');
    const currentRep = await db.getFirstAsync<{ id: string }>(
      `SELECT id FROM classes
       WHERE id = ? AND is_rep = 1 AND rep_user_id = ?`,
      classId, token.issued_by_user_id
    );
    if (!currentRep) throw new Error('The handover code was not issued by this class’s current Rep.');
    await db.runAsync(
      `UPDATE class_members SET role = 'student'
       WHERE class_id = ? AND user_id = ?`,
      classId, token.issued_by_user_id
    );
    await db.runAsync(
      `UPDATE class_members SET role = 'rep'
       WHERE class_id = ? AND user_id = ?`,
      classId, session.user_id
    );
    await db.runAsync(
      `UPDATE classes SET is_rep = 1, rep_user_id = ?, rep_name = ?, updated_at = ?
       WHERE id = ?`,
      session.user_id, session.name, new Date().toISOString(), classId
    );
  });
  return { success: true };
}

export async function issueRepHandoverCode(classId: string): Promise<string> {
  if (!IS_DEV_TESTING) {
    throw new Error('Rep handover requires server authorization in production.');
  }
  const db = await getDatabase();
  const session = await db.getFirstAsync<{ user_id: string }>(
    `SELECT user_id FROM app_session WHERE id = 1`
  );
  const rep = await db.getFirstAsync<{ id: string }>(
    `SELECT id FROM classes WHERE id = ? AND is_rep = 1 AND rep_user_id = ?`,
    classId, session?.user_id || ''
  );
  if (!rep || !session) throw new Error('Only this class’s Rep can issue a handover code.');

  let code = '';
  let inserted = false;
  while (!inserted) {
    code = randomJoinCode() + randomJoinCode();
    const result = await db.runAsync(
      `INSERT OR IGNORE INTO rep_handover_tokens (code, class_id, issued_by_user_id)
       VALUES (?, ?, ?)`,
      code, classId, session.user_id
    );
    inserted = result.changes === 1;
  }
  return code;
}

export async function leaveClass(classId: string): Promise<void> {
  const db = await getDatabase();
  const session = await db.getFirstAsync<{ user_id: string }>(
    `SELECT user_id FROM app_session WHERE id = 1`
  );
  if (!session) throw new Error('Sign in before leaving a class.');
  const rep = await db.getFirstAsync<{ id: string }>(
    `SELECT id FROM classes WHERE id = ? AND is_rep = 1 AND rep_user_id = ?`,
    classId, session.user_id
  );
  if (rep) throw new Error('Transfer Class Rep authority before leaving this class.');
  await db.runAsync(
    `DELETE FROM class_members WHERE class_id = ? AND user_id = ?`,
    classId, session.user_id
  );
  await db.runAsync(
    `UPDATE classes SET member_count = (
       SELECT COUNT(*) FROM class_members WHERE class_id = ?
     ), updated_at = ? WHERE id = ?`,
    classId, new Date().toISOString(), classId
  );
}

export async function fetchClassLessonHistory(classId?: string): Promise<LessonHistoryEntry[]> {
  const db = await getDatabase();
  const classes = await fetchMyClassDetails();
  const accessibleUnitIds = classes
    .filter((cls) => !classId || cls.id === classId)
    .flatMap((cls) => cls.units.map((unit) => unit.id));
  if (accessibleUnitIds.length === 0) return [];
  const placeholders = accessibleUnitIds.map(() => '?').join(', ');
  const rows = await db.getAllAsync<any>(
    `SELECT lh.* FROM lesson_history lh
     WHERE lh.unit_id IN (${placeholders})
     ORDER BY lh.changed_at DESC`,
    ...accessibleUnitIds
  );
  return rows.map((r) => ({
    id: r.id,
    unitId: r.unit_id,
    unitCode: r.unit_code,
    lessonId: r.lesson_id,
    changedBy: r.changed_by,
    changeSummary: r.change_summary,
    changedAt: r.changed_at,
    summary: r.change_summary,
    editor: r.changed_by,
    timestamp: r.changed_at,
  }));
}

export async function fetchUnitRosterForLecturer(unitId: string): Promise<Array<{
  id: string;
  name: string;
  regNo: string;
  status: 'pending' | 'submitted' | 'graded';
}>> {
  const db = await getDatabase();
  const session = await db.getFirstAsync<{ user_id: string; role: string }>(
    `SELECT u.id AS user_id, u.role FROM app_session s
     JOIN users u ON u.id = s.user_id WHERE s.id = 1`
  );
  if (!session || session.role !== 'lecturer') throw new Error('Sign in with a lecturer account.');
  const unit = await db.getFirstAsync<any>(
    `SELECT u.class_id FROM units u
     JOIN lecturer_invites li ON li.unit_id = u.id
     WHERE u.id = ? AND li.lecturer_user_id = ? AND li.status = 'accepted'`,
    unitId, session.user_id
  );
  if (!unit) throw new Error('This lecturer account has no access to the unit roster.');
  const members = await db.getAllAsync<any>(
    `SELECT cm.* FROM unit_enrollments ue
     JOIN class_members cm ON cm.id = ue.member_id
     WHERE ue.unit_id = ?
     ORDER BY cm.name ASC`,
    unitId
  );
  const subs = await db.getAllAsync<any>(
    `SELECT submitter_user_id, members_snapshot_user_ids_json, released
     FROM submissions WHERE unit_id = ?`,
    unitId
  );
  const submissions = subs.map((submission) => ({
    ...submission,
    memberUserIds: JSON.parse(submission.members_snapshot_user_ids_json || '[]') as string[],
  }));

  return members
    .map((m) => {
      const matches = submissions.filter((submission) => {
        if (!m.user_id) return false;
        if (submission.submitter_user_id === m.user_id) return true;
        return submission.memberUserIds.includes(m.user_id);
      });
      const status: 'pending' | 'submitted' | 'graded' = matches.length === 0
        ? 'pending'
        : matches.some((submission) => submission.released)
        ? 'graded'
        : 'submitted';
      return {
        id: m.id,
        name: m.name,
        regNo: m.reg_no,
        status,
      };
    });
}
