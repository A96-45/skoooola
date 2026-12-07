import * as Crypto from 'expo-crypto';
import { getDatabase, withSerializedTransaction } from '../database/LocalDatabase';
import { enqueueOutbox } from '../sync/SyncQueue';
import { getCurrentUnitGroup } from './groupMembership';
import { IS_DEV_TESTING } from '../../config/env';
import { supabase } from '../supabaseClient';
import { syncUserNotifications } from '../NotificationSync';
import { assertLecturerUnitAccess } from './access';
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

interface ServerClass {
  class_id: string;
  name: string;
  join_code: string;
  rep_name: string;
  university: string;
  programme: string;
  year: string;
  semester: string;
  member_count: number;
}

interface ServerClassUnit {
  id: string;
  class_id: string;
  code: string;
  title: string;
  description: string;
  invited_email: string | null;
  invite_status: 'accepted' | 'pending' | 'declined' | 'unassigned';
  enrolled_count: number;
}

type LocalClassSession = { user_id: string; role: string; name: string };

const classDetailsRefreshes = new Map<string, Promise<ClassDetail[]>>();
let classDetailsRefreshQueue: Promise<void> = Promise.resolve();

function parseServerClass(value: unknown): ServerClass | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  if (
    typeof record.class_id !== 'string' ||
    typeof record.name !== 'string' ||
    typeof record.join_code !== 'string' ||
    typeof record.rep_name !== 'string' ||
    typeof record.university !== 'string' ||
    typeof record.programme !== 'string' ||
    typeof record.year !== 'string' ||
    typeof record.semester !== 'string' ||
    typeof record.member_count !== 'number'
  ) {
    return null;
  }
  return {
    class_id: record.class_id,
    name: record.name,
    join_code: record.join_code,
    rep_name: record.rep_name,
    university: record.university,
    programme: record.programme,
    year: record.year,
    semester: record.semester,
    member_count: record.member_count,
  };
}

async function cacheServerClass(
  db: Awaited<ReturnType<typeof getDatabase>>,
  serverClass: ServerClass,
  user: { id: string; name: string },
  membershipRole: 'student' | 'rep',
  cacheMembership = true,
): Promise<void> {
  const now = new Date().toISOString();
  await withSerializedTransaction(db, async () => {
    await db.runAsync(
      `INSERT INTO classes
         (id, name, join_code, university, programme, year, semester, rep_name,
          is_rep, is_joined, member_count, rep_user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         join_code = excluded.join_code,
         university = excluded.university,
         programme = excluded.programme,
         year = excluded.year,
         semester = excluded.semester,
         rep_name = excluded.rep_name,
         rep_user_id = CASE WHEN excluded.is_rep = 1 THEN excluded.rep_user_id ELSE classes.rep_user_id END,
         is_rep = excluded.is_rep,
         member_count = excluded.member_count,
         updated_at = ?`,
      serverClass.class_id,
      serverClass.name,
      serverClass.join_code,
      serverClass.university,
      serverClass.programme,
      serverClass.year,
      serverClass.semester,
      serverClass.rep_name,
      membershipRole === 'rep' ? 1 : 0,
      serverClass.member_count,
      membershipRole === 'rep' ? user.id : null,
      now,
    );
    if (cacheMembership) {
      const existingMember = await db.getFirstAsync<{ id: string }>(
        `SELECT id FROM class_members WHERE class_id = ? AND user_id = ?`,
        serverClass.class_id,
        user.id,
      );
      if (existingMember) {
        await db.runAsync(
          `UPDATE class_members SET role = ?, name = ? WHERE id = ?`,
          membershipRole,
          membershipRole === 'rep' ? serverClass.rep_name : user.name,
          existingMember.id,
        );
      } else {
        await db.runAsync(
          `INSERT INTO class_members (id, class_id, name, reg_no, role, joined_at, user_id)
           VALUES (?, ?, ?, '', ?, ?, ?)`,
          Crypto.randomUUID(),
          serverClass.class_id,
          membershipRole === 'rep' ? serverClass.rep_name : user.name,
          membershipRole,
          now.slice(0, 10),
          user.id,
        );
      }
    }
  });
}

async function cacheServerRoster(
  db: Awaited<ReturnType<typeof getDatabase>>,
  members: {
    id: string;
    class_id: string;
    user_id: string | null;
    role: 'student' | 'rep';
    display_name: string;
    reg_no: string;
    joined_at: string;
  }[],
): Promise<void> {
  await withSerializedTransaction(db, async () => {
    for (const member of members) {
      const existing = await db.getFirstAsync<{ id: string }>(
        `SELECT id FROM class_members
         WHERE id = ? OR server_id = ? OR (class_id = ? AND user_id = ?)
         LIMIT 1`,
        member.id,
        member.id,
        member.class_id,
        member.user_id || '',
      );
      if (existing) {
        await db.runAsync(
          `UPDATE class_members
           SET server_id = ?, name = ?, reg_no = ?, role = ?, joined_at = ?
           WHERE id = ?`,
          member.id,
          member.display_name,
          member.reg_no,
          member.role,
          member.joined_at,
          existing.id,
        );
      } else {
        await db.runAsync(
          `INSERT INTO class_members
             (id, server_id, class_id, name, reg_no, role, joined_at, user_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          member.id,
          member.id,
          member.class_id,
          member.display_name,
          member.reg_no,
          member.role,
          member.joined_at,
          member.user_id,
        );
      }
    }

    const classIds = [...new Set(members.map((member) => member.class_id))];
    for (const classId of classIds) {
      const serverMemberIds = members
        .filter((member) => member.class_id === classId)
        .map((member) => member.id);
      if (serverMemberIds.length > 0) {
        await db.runAsync(
          `DELETE FROM class_members
           WHERE class_id = ? AND server_id IS NOT NULL
             AND server_id NOT IN (${serverMemberIds.map(() => '?').join(', ')})`,
          classId,
          ...serverMemberIds,
        );
      } else {
        await db.runAsync(
          `DELETE FROM class_members WHERE class_id = ? AND server_id IS NOT NULL`,
          classId,
        );
      }
    }
  });
}

async function cacheServerClassUnits(
  db: Awaited<ReturnType<typeof getDatabase>>,
  classIds: string[],
): Promise<void> {
  if (classIds.length === 0) return;
  const [unitsResult, announcementsResult, membersResult] = await Promise.all([
    supabase
      .from('class_units')
      .select('id, class_id, code, title, description, invited_email, invite_status, enrolled_count')
      .in('class_id', classIds)
      .is('archived_at', null),
    supabase
      .from('class_announcements')
      .select('id, class_id, title, body, author_name, created_at')
      .in('class_id', classIds)
      .order('created_at', { ascending: false }),
    supabase
      .from('class_members')
      .select('id, user_id')
      .in('class_id', classIds)
      .eq('status', 'active'),
  ]);
  if (unitsResult.error) throw new Error('Could not load class units from the server.');
  if (announcementsResult.error) throw new Error('Could not load class announcements from the server.');
  if (membersResult.error) throw new Error('Could not load class membership details from the server.');

  const parsedUnits = (unitsResult.data || []) as ServerClassUnit[];
  const unitIds = parsedUnits.map((unit) => unit.id);

  const memberServerIdToUser = new Map(
    (membersResult.data || []).map((member) => [member.id, member.user_id]),
  );
  const [lessonsResult, enrollmentsResult, exclusionsResult, lecturerNamesResult, unitAnnouncementsResult, resourcesResult, topicsResult, assessmentsResult] = unitIds.length
    ? await Promise.all([
        supabase
          .from('class_unit_lessons')
          .select('id, class_unit_id, day, start_time, end_time, venue, status, online_link, status_note')
          .in('class_unit_id', unitIds),
        supabase
          .from('class_unit_enrollments')
          .select('class_unit_id, user_id')
          .in('class_unit_id', unitIds)
          .is('revoked_at', null),
        supabase
          .from('class_unit_exclusions')
          .select('class_unit_id, class_member_id')
          .in('class_unit_id', unitIds)
          .is('revoked_at', null),
        supabase.rpc('get_unit_lecturer_display_names', { p_class_unit_ids: unitIds }),
        supabase
          .from('class_unit_announcements')
          .select('id, class_unit_id, title, body, author_name, created_at')
          .in('class_unit_id', unitIds)
          .order('created_at', { ascending: false }),
        supabase
          .from('class_unit_resources')
          .select('id, class_unit_id, title, file_name, file_size_bytes, mime_type, category, storage_path, uploaded_at')
          .in('class_unit_id', unitIds)
          .is('archived_at', null)
          .order('uploaded_at', { ascending: false }),
        supabase
          .from('class_unit_topics')
          .select('id, class_unit_id, title, description, sort_order')
          .in('class_unit_id', unitIds)
          .order('sort_order', { ascending: true }),
        supabase
          .from('class_unit_assessments')
          .select('id, class_unit_id, assessment_type, scheduled_at, venue')
          .in('class_unit_id', unitIds),
      ])
    : [
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
        { data: [], error: null },
      ];
  const resourceSchemaUnavailable = Boolean(
    resourcesResult.error &&
      (resourcesResult.error.code === 'PGRST205' ||
        /class_unit_resources.*(schema cache|does not exist)/i.test(resourcesResult.error.message)),
  );
  if (
    lessonsResult.error ||
    enrollmentsResult.error ||
    exclusionsResult.error ||
    unitAnnouncementsResult.error ||
    topicsResult.error ||
    assessmentsResult.error ||
    (resourcesResult.error && !resourceSchemaUnavailable)
  ) {
    throw new Error('Could not load class unit details from the server.');
  }

  const syncedTopics = [...(topicsResult.data || [])];
  const syncedAssessments = [...(assessmentsResult.data || [])];
  const localRole = await db.getFirstAsync<{ role: string }>(
    `SELECT u.role FROM app_session s JOIN users u ON u.id = s.user_id WHERE s.id = 1`,
  );
  if (!IS_DEV_TESTING && localRole?.role === 'lecturer') {
    // One-time bridge for topics/schedules authored before these records had a
    // server table. Only bootstrap a unit if the server has no records yet.
    for (const unit of parsedUnits) {
      if (!syncedTopics.some((topic) => topic.class_unit_id === unit.id)) {
        const legacyTopics = await db.getAllAsync<any>(
          `SELECT id, title, description, sort_order FROM topics WHERE unit_id = ? ORDER BY sort_order`,
          unit.id,
        );
        if (legacyTopics.length) {
          const records = legacyTopics.map((topic) => ({
            id: topic.id, class_unit_id: unit.id, title: topic.title,
            description: topic.description || '', sort_order: topic.sort_order,
          }));
          const { error } = await supabase.from('class_unit_topics').upsert(records, { onConflict: 'id' });
          if (error) console.warn('Could not migrate saved unit topics to the server:', error.message);
          syncedTopics.push(...records);
        }
      }
      if (!syncedAssessments.some((assessment) => assessment.class_unit_id === unit.id)) {
        const legacyAssessments = await db.getAllAsync<any>(
          `SELECT id, type, date, venue FROM assessments WHERE unit_id = ? AND date IS NOT NULL`,
          unit.id,
        );
        if (legacyAssessments.length) {
          const records = legacyAssessments.map((assessment) => ({
            id: assessment.id, class_unit_id: unit.id,
            assessment_type: assessment.type, scheduled_at: assessment.date,
            venue: assessment.venue || '',
          }));
          const { error } = await supabase.from('class_unit_assessments').upsert(records, {
            onConflict: 'class_unit_id,assessment_type',
          });
          if (error) console.warn('Could not migrate saved assessment dates to the server:', error.message);
          syncedAssessments.push(...records);
        }
      }
    }
  }
  const lecturerNamesByUnit = new Map<string, string[]>();
  for (const row of lecturerNamesResult.data || []) {
    const names = lecturerNamesByUnit.get(row.class_unit_id) || [];
    if (!names.includes(row.lecturer_name)) names.push(row.lecturer_name);
    lecturerNamesByUnit.set(row.class_unit_id, names);
  }

  const localRoster = await db.getAllAsync<{ id: string; server_id: string | null }>(
    `SELECT id, server_id FROM class_members
     WHERE class_id IN (${classIds.map(() => '?').join(', ')})`,
    ...classIds,
  );
  const serverMemberToLocal = new Map(localRoster
    .filter((member) => member.server_id)
    .map((member) => [member.server_id as string, member.id]));
  const userToLocalMember = new Map<string, string>();
  for (const [serverId, userId] of memberServerIdToUser) {
    const localId = serverMemberToLocal.get(serverId);
    if (localId) userToLocalMember.set(userId, localId);
  }

  await withSerializedTransaction(db, async () => {
    for (const unit of parsedUnits) {
      const lecturers = lecturerNamesByUnit.get(unit.id) || [];
      await db.runAsync(
        `INSERT INTO units
           (id, class_id, code, title, description, lecturers_json, invite_status,
            invited_email, enrolled_count)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           class_id = excluded.class_id,
           code = excluded.code,
           title = excluded.title,
           description = excluded.description,
           lecturers_json = excluded.lecturers_json,
           invite_status = excluded.invite_status,
           invited_email = excluded.invited_email,
           enrolled_count = excluded.enrolled_count,
           updated_at = ?`,
        unit.id,
        unit.class_id,
        unit.code,
        unit.title,
        unit.description,
        JSON.stringify(lecturers),
        unit.invite_status,
        unit.invited_email,
        unit.enrolled_count,
        new Date().toISOString(),
      );

      const unitLessons = (lessonsResult.data || []).filter(
        (lesson) => lesson.class_unit_id === unit.id,
      );
      for (const lesson of unitLessons) {
        await db.runAsync(
          `INSERT INTO lessons
             (id, unit_id, day, start_time, end_time, venue, status, online_link, status_note, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             unit_id = excluded.unit_id,
             day = excluded.day,
             start_time = excluded.start_time,
             end_time = excluded.end_time,
             venue = excluded.venue,
             status = excluded.status,
             online_link = excluded.online_link,
             status_note = excluded.status_note,
             updated_at = excluded.updated_at`,
          lesson.id,
          unit.id,
          lesson.day,
          lesson.start_time,
          lesson.end_time,
          lesson.venue,
          lesson.status,
          lesson.online_link,
          lesson.status_note,
          new Date().toISOString(),
        );
      }
      if (unitLessons.length > 0) {
        await db.runAsync(
          `DELETE FROM lessons
           WHERE unit_id = ? AND id NOT IN (${unitLessons.map(() => '?').join(', ')})`,
          unit.id,
          ...unitLessons.map((lesson) => lesson.id),
        );
      } else {
        await db.runAsync(`DELETE FROM lessons WHERE unit_id = ?`, unit.id);
      }

      const unitTopics = syncedTopics.filter((topic) => topic.class_unit_id === unit.id);
      for (const topic of unitTopics) {
        await db.runAsync(
          `INSERT INTO topics (id, unit_id, title, description, progress, sort_order)
           VALUES (?, ?, ?, ?, 'not_started', ?)
           ON CONFLICT(id) DO UPDATE SET
             unit_id = excluded.unit_id, title = excluded.title,
             description = excluded.description, sort_order = excluded.sort_order`,
          topic.id, unit.id, topic.title, topic.description || '', topic.sort_order,
        );
      }
      if (unitTopics.length > 0) {
        await db.runAsync(
          `DELETE FROM topics WHERE unit_id = ? AND id NOT IN (${unitTopics.map(() => '?').join(', ')})`,
          unit.id, ...unitTopics.map((topic) => topic.id),
        );
      } else {
        await db.runAsync(`DELETE FROM topics WHERE unit_id = ?`, unit.id);
      }

      const unitAssessments = syncedAssessments.filter(
        (assessment) => assessment.class_unit_id === unit.id,
      );
      for (const assessment of unitAssessments) {
        await db.runAsync(
          `INSERT INTO assessments (id, unit_id, unit_code, unit_name, type, date, venue, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'upcoming')
           ON CONFLICT(id) DO UPDATE SET
             unit_id = excluded.unit_id, unit_code = excluded.unit_code,
             unit_name = excluded.unit_name, type = excluded.type,
             date = excluded.date, venue = excluded.venue, status = 'upcoming'`,
          assessment.id, unit.id, unit.code, unit.title, assessment.assessment_type,
          assessment.scheduled_at, assessment.venue || '',
        );
      }
      if (unitAssessments.length > 0) {
        await db.runAsync(
          `DELETE FROM assessments WHERE unit_id = ? AND id NOT IN (${unitAssessments.map(() => '?').join(', ')})`,
          unit.id, ...unitAssessments.map((assessment) => assessment.id),
        );
      } else {
        await db.runAsync(`DELETE FROM assessments WHERE unit_id = ?`, unit.id);
      }

      const unitAnnouncements = (unitAnnouncementsResult.data || []).filter(
        (announcement) => announcement.class_unit_id === unit.id,
      );
      for (const announcement of unitAnnouncements) {
        await db.runAsync(
          `INSERT INTO unit_announcements (id, unit_id, title, body, author, created_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             unit_id = excluded.unit_id,
             title = excluded.title,
             body = excluded.body,
             author = excluded.author,
             created_at = excluded.created_at`,
          announcement.id,
          unit.id,
          announcement.title,
          announcement.body,
          announcement.author_name,
          announcement.created_at,
        );
      }
      if (unitAnnouncements.length > 0) {
        await db.runAsync(
          `DELETE FROM unit_announcements
           WHERE unit_id = ? AND id NOT IN (${unitAnnouncements.map(() => '?').join(', ')})`,
          unit.id,
          ...unitAnnouncements.map((announcement) => announcement.id),
        );
      } else {
        await db.runAsync(`DELETE FROM unit_announcements WHERE unit_id = ?`, unit.id);
      }

      if (!resourceSchemaUnavailable) {
        const unitResources = (resourcesResult.data || []).filter(
          (resource) => resource.class_unit_id === unit.id,
        );
        for (const resource of unitResources) {
          await db.runAsync(
            `INSERT INTO unit_resources
               (id, unit_id, title, file_name, file_size, file_uri, category, uploaded_at,
                storage_path, mime_type, file_size_bytes)
             VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               unit_id = excluded.unit_id,
               title = excluded.title,
               file_name = excluded.file_name,
               file_size = excluded.file_size,
               file_uri = NULL,
               category = excluded.category,
               uploaded_at = excluded.uploaded_at,
               storage_path = excluded.storage_path,
               mime_type = excluded.mime_type,
               file_size_bytes = excluded.file_size_bytes,
               local_uri = CASE WHEN unit_resources.storage_path = excluded.storage_path
                                THEN unit_resources.local_uri ELSE NULL END,
               cached_user_id = CASE WHEN unit_resources.storage_path = excluded.storage_path
                                     THEN unit_resources.cached_user_id ELSE NULL END,
               cached_at = CASE WHEN unit_resources.storage_path = excluded.storage_path
                                THEN unit_resources.cached_at ELSE NULL END`,
            resource.id,
            unit.id,
            resource.title,
            resource.file_name,
            `${Math.max(1, Math.round(resource.file_size_bytes / 1024))} KB`,
            resource.category,
            resource.uploaded_at,
            resource.storage_path,
            resource.mime_type,
            resource.file_size_bytes,
          );
        }
        if (unitResources.length > 0) {
          await db.runAsync(
            `DELETE FROM unit_resources
             WHERE unit_id = ? AND storage_path IS NOT NULL
               AND id NOT IN (${unitResources.map(() => '?').join(', ')})`,
            unit.id,
            ...unitResources.map((resource) => resource.id),
          );
        } else {
          await db.runAsync(
            `DELETE FROM unit_resources WHERE unit_id = ? AND storage_path IS NOT NULL`,
            unit.id,
          );
        }
      }

      const unitEnrollments = (enrollmentsResult.data || []).filter(
        (enrollment) => enrollment.class_unit_id === unit.id,
      );
      const cachedEnrollmentMemberIds: string[] = [];
      for (const enrollment of unitEnrollments) {
        const memberId = userToLocalMember.get(enrollment.user_id);
        if (!memberId) continue;
        cachedEnrollmentMemberIds.push(memberId);
        await db.runAsync(
          `INSERT INTO unit_enrollments (id, unit_id, member_id)
           VALUES (?, ?, ?)
           ON CONFLICT(unit_id, member_id) DO NOTHING`,
          Crypto.randomUUID(),
          unit.id,
          memberId,
        );
      }
      if (cachedEnrollmentMemberIds.length > 0) {
        await db.runAsync(
          `DELETE FROM unit_enrollments
           WHERE unit_id = ? AND member_id NOT IN (${cachedEnrollmentMemberIds.map(() => '?').join(', ')})`,
          unit.id,
          ...cachedEnrollmentMemberIds,
        );
      } else {
        await db.runAsync(`DELETE FROM unit_enrollments WHERE unit_id = ?`, unit.id);
      }

      const unitExclusions = (exclusionsResult.data || []).filter(
        (exclusion) => exclusion.class_unit_id === unit.id,
      );
      const cachedExcludedMemberIds: string[] = [];
      for (const exclusion of unitExclusions) {
        const memberId = serverMemberToLocal.get(exclusion.class_member_id);
        if (memberId) {
          cachedExcludedMemberIds.push(memberId);
          await db.runAsync(
            `INSERT INTO unit_exclusions (member_id, unit_id) VALUES (?, ?)
             ON CONFLICT(member_id, unit_id) DO NOTHING`,
            memberId,
            unit.id,
          );
        }
      }
      if (cachedExcludedMemberIds.length > 0) {
        await db.runAsync(
          `DELETE FROM unit_exclusions
           WHERE unit_id = ? AND member_id NOT IN (${cachedExcludedMemberIds.map(() => '?').join(', ')})`,
          unit.id,
          ...cachedExcludedMemberIds,
        );
      } else {
        await db.runAsync(`DELETE FROM unit_exclusions WHERE unit_id = ?`, unit.id);
      }
    }

    for (const announcement of announcementsResult.data || []) {
      await db.runAsync(
        `INSERT INTO class_announcements (id, class_id, title, body, author, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           title = excluded.title,
           body = excluded.body,
           author = excluded.author,
           created_at = excluded.created_at`,
        announcement.id,
        announcement.class_id,
        announcement.title,
        announcement.body,
        announcement.author_name,
        announcement.created_at,
      );
    }
  });
}

export async function hydrateClassDetail(
  classId: string,
  options: { cachedOnly?: boolean; authorizedUnitIds?: string[]; unitId?: string } = {},
): Promise<ClassDetail | null> {
  const cachedOnly = options.cachedOnly ?? false;
  const db = await getDatabase();
  const session = await db.getFirstAsync<{ user_id: string; role: string; name: string }>(
    `SELECT u.id AS user_id, u.role, u.name
     FROM app_session s JOIN users u ON u.id = s.user_id
     WHERE s.id = 1`
  );
  const c = await db.getFirstAsync<any>(
    `SELECT * FROM classes WHERE id = ? AND deleted_at IS NULL`,
    classId
  );
  if (!c || !session) return null;

  let isRep = session.role === 'student' && c.is_rep && c.rep_user_id === session.user_id;
  let serverMembership: { role: string } | null = null;
  let serverRoster: {
    id: string;
    user_id: string;
    display_name: string;
    reg_no: string;
    joined_at: string;
  }[] = [];
  let serverLecturerUnitIds: string[] = [];
  let serverClassUnitIds: string[] = [];
  const member = session.role === 'student'
    ? await db.getFirstAsync<{ id: string; role: string }>(
        `SELECT id, role FROM class_members WHERE class_id = ? AND user_id = ?`,
        classId, session.user_id
      )
    : null;
  if (cachedOnly && session.role === 'student' && !member) return null;

  if (!cachedOnly && !IS_DEV_TESTING && session.role === 'student') {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user || authData.user.id !== session.user_id) {
      throw new Error('Your signed-in account could not be verified. Sign in again.');
    }
    const { data, error } = await supabase
      .from('class_members')
      .select('id, role')
      .eq('class_id', classId)
      .eq('user_id', session.user_id)
      .eq('status', 'active')
      .maybeSingle();
    if (error) throw new Error('Could not verify your membership with the server.');
    serverMembership = data;
    isRep = data?.role === 'rep';
    if (serverMembership) {
      const { data: roster, error: rosterError } = await supabase
        .from('class_members')
        .select('id, user_id, display_name, reg_no, joined_at')
        .eq('class_id', classId)
        .eq('status', 'active')
        .order('joined_at', { ascending: true });
      if (rosterError) throw new Error('Could not load the server class roster.');
      serverRoster = roster || [];
    }
  } else if (!cachedOnly && !IS_DEV_TESTING && session.role === 'lecturer') {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user || authData.user.id !== session.user_id) {
      throw new Error('Your signed-in account could not be verified. Sign in again.');
    }
    const { data: assignments, error: assignmentsError } = await supabase
      .from('class_unit_staff')
      .select('class_unit_id')
      .eq('user_id', session.user_id)
      .is('revoked_at', null);
    if (assignmentsError) throw new Error('Could not verify your lecturer unit assignments.');
    const assignedUnitIds = (assignments || []).map((assignment) => assignment.class_unit_id);
    if (assignedUnitIds.length > 0) {
      const { data: assignedUnits, error: assignedUnitsError } = await supabase
        .from('class_units')
        .select('id')
        .eq('class_id', classId)
        .in('id', assignedUnitIds)
        .is('archived_at', null);
      if (assignedUnitsError) throw new Error('Could not verify your access to this class.');
      serverLecturerUnitIds = (assignedUnits || []).map((unit) => unit.id);
    }
    if (serverLecturerUnitIds.length > 0) {
      const { data: roster, error: rosterError } = await supabase
        .from('class_members')
        .select('id, user_id, display_name, reg_no, joined_at')
        .eq('class_id', classId)
        .eq('status', 'active')
        .order('joined_at', { ascending: true });
      if (rosterError) throw new Error('Could not load the assigned unit roster.');
      serverRoster = roster || [];
    }
  }

  if (cachedOnly && session.role === 'student' && member) {
    isRep = member.role === 'rep';
    const cachedUnits = isRep
      ? await db.getAllAsync<{ id: string }>(
          `SELECT id FROM units WHERE class_id = ? ORDER BY created_at ASC`,
          classId,
        )
      : await db.getAllAsync<{ id: string }>(
          `SELECT u.id FROM units u
           JOIN unit_enrollments ue ON ue.unit_id = u.id
           WHERE u.class_id = ? AND ue.member_id = ?
           ORDER BY u.created_at ASC`,
          classId,
          member.id,
        );
    serverClassUnitIds = cachedUnits.map((unit) => unit.id);
  } else if (cachedOnly && session.role === 'lecturer') {
    const cachedUnits = options.authorizedUnitIds
      ? options.authorizedUnitIds.map((id) => ({ id }))
      : (await db.getAllAsync<{ id: string }>(
          `SELECT u.id FROM units u
           WHERE u.class_id = ? AND u.invite_status = 'accepted'
           ORDER BY u.created_at ASC`,
          classId,
        ));
    serverLecturerUnitIds = cachedUnits.map((unit) => unit.id);
  } else if (!cachedOnly && !IS_DEV_TESTING && session.role === 'student' && serverMembership) {
    const { data: classUnits, error: classUnitsError } = await supabase
      .from('class_units')
      .select('id')
      .eq('class_id', classId)
      .is('archived_at', null);
    if (classUnitsError) throw new Error('Could not verify the available class units.');
    const availableUnitIds = (classUnits || []).map((unit) => unit.id);
    if (isRep) {
      serverClassUnitIds = availableUnitIds;
    } else if (availableUnitIds.length > 0) {
      const { data: enrollments, error: enrollmentsError } = await supabase
        .from('class_unit_enrollments')
        .select('class_unit_id')
        .eq('user_id', session.user_id)
        .is('revoked_at', null)
        .in('class_unit_id', availableUnitIds);
      if (enrollmentsError) throw new Error('Could not verify your unit enrollment.');
      serverClassUnitIds = (enrollments || []).map((enrollment) => enrollment.class_unit_id);
    }
  }
  const acceptedLecturerUnit = (IS_DEV_TESTING || cachedOnly) && session.role === 'lecturer'
    ? await db.getFirstAsync<{ id: string }>(
        `SELECT u.id FROM units u
         JOIN lecturer_invites li ON li.unit_id = u.id
         WHERE u.class_id = ? AND li.lecturer_user_id = ? AND li.status = 'accepted'
         LIMIT 1`,
        classId, session.user_id
      )
    : null;
  if (!cachedOnly && !IS_DEV_TESTING && session.role === 'student' && !serverMembership) return null;
  if (IS_DEV_TESTING && !isRep && !member && !acceptedLecturerUnit) return null;
  if (cachedOnly && session.role === 'student' && !member) return null;
  if (cachedOnly && session.role === 'lecturer' && serverLecturerUnitIds.length === 0) return null;
  if (!IS_DEV_TESTING && session.role === 'lecturer' && serverLecturerUnitIds.length === 0) return null;

  const memberRows = options.unitId
    ? []
    : !cachedOnly && !IS_DEV_TESTING && (session.role === 'student' || session.role === 'lecturer')
    ? serverRoster
    : session.role === 'lecturer'
    ? cachedOnly
      ? options.authorizedUnitIds?.length
        ? await db.getAllAsync<any>(
            `SELECT DISTINCT cm.* FROM class_members cm
             JOIN unit_enrollments ue ON ue.member_id = cm.id
             WHERE cm.class_id = ?
               AND ue.unit_id IN (${options.authorizedUnitIds.map(() => '?').join(', ')})
             ORDER BY cm.joined_at ASC`,
            classId,
            ...options.authorizedUnitIds,
          )
        : []
      : await db.getAllAsync<any>(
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
  const exclusionRows = options.unitId
    ? []
    : await db.getAllAsync<any>(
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

  let members: ClassMember[];
  if (options.unitId) {
    members = [];
  } else if (!cachedOnly && !IS_DEV_TESTING && (session.role === 'student' || session.role === 'lecturer')) {
    const localMembers = await db.getAllAsync<{ id: string; server_id: string | null }>(
      `SELECT id, server_id FROM class_members
       WHERE class_id = ? AND server_id IS NOT NULL`,
      classId,
    );
    const localIdByServerId = new Map(
      localMembers.map((localMember) => [localMember.server_id as string, localMember.id]),
    );
    members = serverRoster.map((serverMember) => {
      const localId = localIdByServerId.get(serverMember.id) || serverMember.id;
      return {
        id: localId,
        serverId: serverMember.id,
        userId: serverMember.user_id || undefined,
        name: serverMember.display_name,
        regNo: serverMember.reg_no,
        joinedAt: serverMember.joined_at,
        excludedUnitIds: exclusionsByMember[localId] || [],
      };
    });
  } else {
    members = memberRows.map((m) => ({
      id: m.id,
      userId: m.user_id || undefined,
      name: m.name,
      regNo: m.reg_no,
      joinedAt: m.joined_at,
      excludedUnitIds: exclusionsByMember[m.id] || [],
    }));
  }

  const annRows = options.unitId || session.role === 'lecturer'
    ? []
    : await db.getAllAsync<any>(
        `SELECT * FROM class_announcements WHERE class_id = ? ORDER BY created_at DESC`,
        classId
      );

  const productionUnitIds = session.role === 'lecturer'
    ? serverLecturerUnitIds
    : serverClassUnitIds;
  const allUnitRows = !IS_DEV_TESTING || cachedOnly
    ? productionUnitIds.length > 0
      ? await db.getAllAsync<any>(
          `SELECT * FROM units
           WHERE class_id = ? AND id IN (${productionUnitIds.map(() => '?').join(', ')})
           ORDER BY created_at ASC`,
          classId,
          ...productionUnitIds,
        )
      : []
    : session.role === 'lecturer'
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
        classId, member?.id || ''
      );

  const unitRows = options.unitId
    ? allUnitRows.filter((unit) => unit.id === options.unitId)
    : allUnitRows;

  const units: ClassUnit[] = [];
  for (const u of unitRows) {
    const [lessonRows, topicRows, resRows, uAnnRows, currentGroup] = await Promise.all([
      db.getAllAsync<any>(`SELECT * FROM lessons WHERE unit_id = ?`, u.id),
      db.getAllAsync<any>(`SELECT * FROM topics WHERE unit_id = ? ORDER BY sort_order ASC`, u.id),
      db.getAllAsync<any>(`SELECT * FROM unit_resources WHERE unit_id = ? ORDER BY uploaded_at DESC`, u.id),
      db.getAllAsync<any>(`SELECT * FROM unit_announcements WHERE unit_id = ? ORDER BY created_at DESC`, u.id),
      session.role === 'student'
        ? getCurrentUnitGroup(db, u.id, session.user_id)
        : Promise.resolve(null),
    ]);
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
      storagePath: r.storage_path || undefined,
      mimeType: r.mime_type || undefined,
      fileSizeBytes: r.file_size_bytes || undefined,
      localUri: r.cached_user_id === session.user_id ? r.local_uri || undefined : undefined,
      cachedAt: r.cached_user_id === session.user_id ? r.cached_at || undefined : undefined,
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
    memberCount: c.member_count,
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
  const session = await db.getFirstAsync<LocalClassSession>(
    `SELECT u.id AS user_id, u.role, u.name
     FROM app_session s JOIN users u ON u.id = s.user_id
     WHERE s.id = 1`
  );
  if (!session) return [];

  const activeRefresh = classDetailsRefreshes.get(session.user_id);
  if (activeRefresh) return activeRefresh;

  const refresh = classDetailsRefreshQueue.then(
    () => fetchMyClassDetailsForSession(db, session),
  );
  classDetailsRefreshQueue = refresh.then(
    () => undefined,
    () => undefined,
  );
  classDetailsRefreshes.set(session.user_id, refresh);
  try {
    return await refresh;
  } finally {
    if (classDetailsRefreshes.get(session.user_id) === refresh) {
      classDetailsRefreshes.delete(session.user_id);
    }
  }
}

async function fetchMyClassDetailsForSession(
  db: Awaited<ReturnType<typeof getDatabase>>,
  session: LocalClassSession,
): Promise<ClassDetail[]> {
  if (!IS_DEV_TESTING && session.role === 'student') {
    const { error: enrollmentRepairError } = await supabase.rpc('sync_my_class_unit_enrollments');
    if (enrollmentRepairError) {
      throw new Error('Could not refresh your class unit enrollments from the server.');
    }
    const { data: memberships, error: membershipsError } = await supabase
      .from('class_members')
      .select('id, class_id, user_id, role, display_name, reg_no, joined_at')
      .eq('user_id', session.user_id)
      .eq('status', 'active');
    if (membershipsError) throw new Error('Could not load your class memberships from the server.');
    if (!memberships?.length) {
      await withSerializedTransaction(db, async () => {
        await db.runAsync(`DELETE FROM class_members WHERE user_id = ?`, session.user_id);
        await db.runAsync(
          `UPDATE classes
           SET is_rep = 0, is_joined = 0, rep_user_id = NULL
           WHERE rep_user_id = ?`,
          session.user_id,
        );
      });
      return [];
    }

    const classIds = [...new Set(memberships.map((membership) => membership.class_id))];
    await withSerializedTransaction(db, async () => {
      await db.runAsync(
        `DELETE FROM class_members
         WHERE user_id = ? AND class_id NOT IN (${classIds.map(() => '?').join(', ')})`,
        session.user_id,
        ...classIds,
      );
      await db.runAsync(
        `UPDATE classes
         SET is_rep = 0, is_joined = 0, rep_user_id = NULL
         WHERE rep_user_id = ?
           AND id NOT IN (${classIds.map(() => '?').join(', ')})`,
        session.user_id,
        ...classIds,
      );
    });
    const [classesResult, rosterResult] = await Promise.all([
      supabase
        .from('classes')
        .select('id, name, join_code, rep_name, university, programme, year, semester, member_count')
        .in('id', classIds),
      supabase
        .from('class_members')
        .select('id, class_id, user_id, role, display_name, reg_no, joined_at')
        .in('class_id', classIds)
        .eq('status', 'active'),
    ]);
    if (classesResult.error) throw new Error('Could not load class details from the server.');
    if (rosterResult.error) throw new Error('Could not load class membership details from the server.');
    const parsedClasses = (classesResult.data || []).map((remoteClass) => parseServerClass({
      class_id: remoteClass.id,
      name: remoteClass.name,
      join_code: remoteClass.join_code,
      rep_name: remoteClass.rep_name,
      university: remoteClass.university,
      programme: remoteClass.programme,
      year: remoteClass.year,
      semester: remoteClass.semester,
      member_count: remoteClass.member_count,
    })).filter((serverClass): serverClass is ServerClass => serverClass !== null);
    const syncedClassIds = new Set(parsedClasses.map((serverClass) => serverClass.class_id));

    for (const serverClass of parsedClasses) {
      const membership = memberships.find((item) => item.class_id === serverClass.class_id);
      if (membership) {
        await cacheServerClass(
          db,
          serverClass,
          { id: session.user_id, name: membership.display_name },
          membership.role === 'rep' ? 'rep' : 'student',
        );
      }
    }
    await cacheServerRoster(db, (rosterResult.data || [])
      .filter((member) => syncedClassIds.has(member.class_id))
      .map((member) => ({
        id: member.id,
        class_id: member.class_id,
        user_id: member.user_id === session.user_id ? session.user_id : null,
        role: member.role === 'rep' ? 'rep' : 'student',
        display_name: member.display_name,
        reg_no: member.reg_no,
        joined_at: member.joined_at,
      })));
    await cacheServerClassUnits(db, [...syncedClassIds]);
    if (session.role === 'student') {
      void import('../UnitResourceCache')
        .then(({ syncStudentUnitResourceDownloads }) =>
          syncStudentUnitResourceDownloads(session.user_id))
        .catch(() => undefined);
      void syncUserNotifications(db, session.user_id);
    }

    const list: ClassDetail[] = [];
    for (const classId of classIds) {
      const hydrated = await hydrateClassDetail(classId, { cachedOnly: true });
      if (hydrated) list.push(hydrated);
    }
    return list;
  }

  if (!IS_DEV_TESTING && session.role === 'lecturer') {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user || authData.user.id !== session.user_id) {
      throw new Error('Your signed-in account could not be verified. Sign in again.');
    }
    const { data: staffAssignments, error: staffError } = await supabase
      .from('class_unit_staff')
      .select('class_unit_id')
      .eq('user_id', session.user_id)
      .is('revoked_at', null);
    if (staffError) throw new Error('Could not load your lecturer unit assignments.');
    const assignedUnitIds = (staffAssignments || []).map((assignment) => assignment.class_unit_id);
    if (assignedUnitIds.length === 0) return [];

    const { data: assignedUnits, error: assignedUnitsError } = await supabase
      .from('class_units')
      .select('id, class_id')
      .in('id', assignedUnitIds)
      .is('archived_at', null);
    if (assignedUnitsError) throw new Error('Could not load your lecturer class assignments.');
    const classIds = [...new Set((assignedUnits || []).map((unit) => unit.class_id))];
    if (classIds.length === 0) return [];

    const [classesResult, rosterResult] = await Promise.all([
      supabase
        .from('classes')
        .select('id, name, join_code, rep_name, university, programme, year, semester, member_count')
        .in('id', classIds),
      supabase
        .from('class_members')
        .select('id, class_id, user_id, role, display_name, reg_no, joined_at')
        .in('class_id', classIds)
        .eq('status', 'active'),
    ]);
    if (classesResult.error) throw new Error('Could not load your lecturer class details.');
    if (rosterResult.error) throw new Error('Could not load your assigned unit rosters.');
    const parsedClasses = (classesResult.data || []).map((remoteClass) => parseServerClass({
      class_id: remoteClass.id,
      name: remoteClass.name,
      join_code: remoteClass.join_code,
      rep_name: remoteClass.rep_name,
      university: remoteClass.university,
      programme: remoteClass.programme,
      year: remoteClass.year,
      semester: remoteClass.semester,
      member_count: remoteClass.member_count,
    })).filter((serverClass): serverClass is ServerClass => serverClass !== null);
    const syncedClassIds = new Set(parsedClasses.map((serverClass) => serverClass.class_id));
    for (const serverClass of parsedClasses) {
      await cacheServerClass(
        db,
        serverClass,
        { id: session.user_id, name: session.name },
        'student',
        false,
      );
    }
    await cacheServerRoster(db, (rosterResult.data || [])
      .filter((member) => syncedClassIds.has(member.class_id))
      .map((member) => ({
        id: member.id,
        class_id: member.class_id,
        user_id: member.user_id === session.user_id ? session.user_id : null,
        role: member.role === 'rep' ? 'rep' : 'student',
        display_name: member.display_name,
        reg_no: member.reg_no,
        joined_at: member.joined_at,
      })));
    await cacheServerClassUnits(db, [...syncedClassIds]);
    const list: ClassDetail[] = [];
    for (const classId of classIds) {
      const authorizedUnitIds = (assignedUnits || [])
        .filter((unit) => unit.class_id === classId)
        .map((unit) => unit.id);
      const hydrated = await hydrateClassDetail(classId, {
        cachedOnly: true,
        authorizedUnitIds,
      });
      if (hydrated) list.push(hydrated);
    }
    return list;
  }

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

export async function fetchCachedMyClassDetails(): Promise<ClassDetail[] | null> {
  const db = await getDatabase();
  const session = await db.getFirstAsync<{ user_id: string; role: string }>(
    `SELECT u.id AS user_id, u.role
     FROM app_session s JOIN users u ON u.id = s.user_id
     WHERE s.id = 1`
  );
  if (!session) return null;

  if (session.role === 'lecturer' && !IS_DEV_TESTING) {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user || authData.user.id !== session.user_id) {
      throw new Error('Your signed-in account could not be verified. Sign in again.');
    }
    const { data: assignments, error: assignmentsError } = await supabase
      .from('class_unit_staff')
      .select('class_unit_id')
      .eq('user_id', session.user_id)
      .is('revoked_at', null);
    if (assignmentsError) throw new Error('Could not verify your lecturer unit assignments.');
    const unitIds = [...new Set((assignments || []).map((assignment) => assignment.class_unit_id))];
    if (unitIds.length === 0) return [];

    const localUnits = await db.getAllAsync<{ id: string; class_id: string }>(
      `SELECT id, class_id FROM units WHERE id IN (${unitIds.map(() => '?').join(', ')})`,
      ...unitIds,
    );
    const unitIdsByClass = new Map<string, string[]>();
    for (const unit of localUnits) {
      const classUnitIds = unitIdsByClass.get(unit.class_id) || [];
      classUnitIds.push(unit.id);
      unitIdsByClass.set(unit.class_id, classUnitIds);
    }
    if (unitIdsByClass.size === 0) return [];

    const details = await Promise.all(
      [...unitIdsByClass].map(([classId, authorizedUnitIds]) =>
        hydrateClassDetail(classId, { cachedOnly: true, authorizedUnitIds }),
      ),
    );
    return details.filter((detail): detail is ClassDetail => detail !== null);
  }

  const rows = session.role === 'lecturer'
    ? await db.getAllAsync<{ id: string }>(
        `SELECT DISTINCT c.id FROM classes c
         JOIN units u ON u.class_id = c.id
         JOIN lecturer_invites li ON li.unit_id = u.id
         WHERE li.lecturer_user_id = ? AND li.status = 'accepted'
           AND c.deleted_at IS NULL
         ORDER BY c.created_at DESC`,
        session.user_id,
      )
    : await db.getAllAsync<{ id: string }>(
        `SELECT DISTINCT c.id FROM classes c
         LEFT JOIN class_members cm ON cm.class_id = c.id AND cm.user_id = ?
         WHERE (cm.id IS NOT NULL OR c.rep_user_id = ?)
           AND c.deleted_at IS NULL
         ORDER BY c.created_at DESC`,
        session.user_id,
        session.user_id,
      );
  if (rows.length === 0) return null;

  const details = await Promise.all(
    session.role === 'lecturer'
      ? rows.map(async (row) => {
          const authorizedUnits = await db.getAllAsync<{ id: string }>(
            `SELECT u.id FROM units u
             JOIN lecturer_invites li ON li.unit_id = u.id
             WHERE u.class_id = ? AND li.lecturer_user_id = ? AND li.status = 'accepted'
             ORDER BY u.created_at ASC`,
            row.id,
            session.user_id,
          );
          if (authorizedUnits.length === 0) return null;
          return hydrateClassDetail(row.id, {
            cachedOnly: true,
            authorizedUnitIds: authorizedUnits.map((unit) => unit.id),
          });
        })
      : rows.map((row) => hydrateClassDetail(row.id, { cachedOnly: true })),
  );
  return details.filter((detail): detail is ClassDetail => detail !== null);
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
  if (!session) throw new Error('Sign in before rotating the class join code.');
  if (!IS_DEV_TESTING) {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user || authData.user.id !== session.user_id) {
      throw new Error('Your signed-in account could not be verified. Sign in again.');
    }
    const { data: nextCode, error } = await supabase.rpc('rotate_class_join_code', {
      p_class_id: classId,
    });
    if (error || typeof nextCode !== 'string') {
      throw new Error('Only this class’s current Rep can rotate its join code.');
    }
    await db.runAsync(
      `UPDATE classes SET join_code = ?, updated_at = ? WHERE id = ?`,
      nextCode,
      new Date().toISOString(),
      classId,
    );
    return nextCode;
  }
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

  if (!IS_DEV_TESTING) {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user || authData.user.id !== session.user_id) {
      return { success: false, error: 'Your signed-in account could not be verified. Sign in again.' };
    }

    const { data: joinedClassId, error: joinError } = await supabase.rpc('join_class_by_code', {
      p_join_code: normalized,
      p_display_name: session.name,
      p_reg_no: '',
    });
    if (joinError || typeof joinedClassId !== 'string') {
      return { success: false, error: joinError?.message || 'Class code is invalid, expired, or revoked.' };
    }

    const { data: remoteClass, error: classError } = await supabase
      .from('classes')
      .select('id, name, join_code, rep_name, university, programme, year, semester, member_count')
      .eq('id', joinedClassId)
      .single();
    if (classError || !remoteClass) {
      return { success: false, error: 'You joined the class, but its details could not be loaded. Try again.' };
    }

    const serverClass = parseServerClass({
      class_id: remoteClass.id,
      name: remoteClass.name,
      join_code: remoteClass.join_code,
      rep_name: remoteClass.rep_name,
      university: remoteClass.university,
      programme: remoteClass.programme,
      year: remoteClass.year,
      semester: remoteClass.semester,
      member_count: remoteClass.member_count,
    });
    if (!serverClass) {
      return { success: false, error: 'The server returned incomplete class details.' };
    }

    await cacheServerClass(db, serverClass, { id: session.user_id, name: session.name }, 'student');
    await fetchMyClassDetails();
    // Class membership and unit content are synced by fetchMyClassDetails. The
    // historical activity backfill is created atomically by the join RPC; wait
    // for its durable notifications to reach SQLite before returning success.
    await syncUserNotifications(db, session.user_id);
    const detail = await hydrateClassDetail(joinedClassId);
    return { success: true, classDetail: detail || undefined };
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
  await withSerializedTransaction(db, async () => {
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

  if (!IS_DEV_TESTING) {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user || authData.user.id !== session.user_id) {
      return { success: false, error: 'Your signed-in account could not be verified. Sign in again.' };
    }

    const { data, error } = await supabase.rpc('claim_class_rep_activation_code', {
      p_code: code,
      p_course_name: input.courseName.trim(),
      p_university: input.university.trim(),
      p_year: input.year.trim(),
      p_semester: input.semester.trim(),
      p_rep_name: input.repName?.trim() || session.name,
    });
    if (error) {
      return { success: false, error: 'Class Rep activation could not be completed. Check your code and try again.' };
    }

    const response = data && typeof data === 'object'
      ? data as Record<string, unknown>
      : null;
    if (
      !response ||
      (response.status !== 'activated' && response.status !== 'already_activated')
    ) {
      return {
        success: false,
        error: typeof response?.message === 'string'
          ? response.message
          : 'Class Rep activation could not be completed. Check your code and try again.',
      };
    }

    const serverClass = parseServerClass(response);
    if (!serverClass) {
      return { success: false, error: 'Activation succeeded, but the server returned incomplete class details. Retry with the same code.' };
    }

    await cacheServerClass(db, serverClass, { id: session.user_id, name: session.name }, 'rep');
    await fetchMyClassDetails();
    const detail = await hydrateClassDetail(serverClass.class_id);
    return { success: true, classDetail: detail || undefined };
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

  await withSerializedTransaction(db, async () => {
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

  if (!IS_DEV_TESTING) {
    const session = await db.getFirstAsync<{ user_id: string }>(
      `SELECT user_id FROM app_session WHERE id = 1`,
    );
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user || authData.user.id !== session?.user_id) {
      return { success: false, error: 'Your signed-in account could not be verified. Sign in again.' };
    }
    const { data, error } = await supabase.rpc('add_class_unit_with_schedule_and_invite', {
      p_class_id: classId,
      p_code: code,
      p_title: title,
      p_description: input.description?.trim() || '',
      p_day: hasDay ? input.day.trim() : null,
      p_start_time: hasStart ? input.startTime.trim() : null,
      p_end_time: hasEnd ? input.endTime.trim() : null,
      p_venue: hasVenue ? input.venue.trim() : null,
      p_lecturer_email: lecturerEmail || null,
    });
    if (error || !data || typeof data !== 'object' || typeof data.unit_id !== 'string') {
      return { success: false, error: error?.message || 'The unit could not be saved to the server.' };
    }
    await fetchMyClassDetails();
    return { success: true, clashWarning };
  }

  await withSerializedTransaction(db, async () => {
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
  if (!IS_DEV_TESTING) {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user || authData.user.id !== session?.user_id) {
      throw new Error('Your signed-in account could not be verified. Sign in again.');
    }
    const localMember = await db.getFirstAsync<{ server_id: string | null }>(
      `SELECT server_id FROM class_members WHERE id = ? AND class_id = ?`,
      memberId,
      classId,
    );
    if (!localMember?.server_id) throw new Error('Class member not found on the server.');
    const { error } = await supabase.rpc('toggle_class_unit_exclusion', {
      p_class_id: classId,
      p_member_id: localMember.server_id,
      p_class_unit_id: unitId,
    });
    if (error) throw new Error(error.message || 'Could not update unit enrollment.');
    await fetchMyClassDetails();
    return;
  }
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
    await withSerializedTransaction(db, async () => {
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
    await withSerializedTransaction(db, async () => {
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
  if (!IS_DEV_TESTING) {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user || authData.user.id !== session?.user_id) {
      throw new Error('Your signed-in account could not be verified. Sign in again.');
    }
    const localMember = await db.getFirstAsync<{ id: string; server_id: string | null }>(
      `SELECT id, server_id FROM class_members
       WHERE class_id = ? AND (id = ? OR server_id = ?)
       LIMIT 1`,
      classId, memberId, memberId,
    );
    if (!localMember?.server_id) throw new Error('Class member not found on the server.');
    const { error } = await supabase.rpc('remove_class_member', {
      p_class_id: classId,
      p_member_id: localMember.server_id,
    });
    if (error) throw new Error(error.message || 'Could not remove the class member.');
    await withSerializedTransaction(db, async () => {
      await db.runAsync(`DELETE FROM class_members WHERE id = ? AND class_id = ?`, localMember.id, classId);
    });
    try { await fetchMyClassDetails(); } catch (refreshError) {
      console.warn('Class member was removed, but the roster refresh failed:', refreshError);
    }
    return;
  }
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
  await withSerializedTransaction(db, async () => {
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
  if (!IS_DEV_TESTING) {
    const session = await db.getFirstAsync<{ user_id: string }>(
      `SELECT user_id FROM app_session WHERE id = 1`,
    );
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user || authData.user.id !== session?.user_id) {
      throw new Error('Your signed-in account could not be verified. Sign in again.');
    }
    const { error } = await supabase.rpc('post_class_announcement', {
      p_class_id: classId,
      p_title: title.trim(),
      p_body: body.trim(),
    });
    if (error) throw new Error(error.message || 'Could not post the announcement.');
    await fetchMyClassDetails();
    return;
  }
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

  await withSerializedTransaction(db, async () => {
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
  if (!IS_DEV_TESTING) {
    const session = await db.getFirstAsync<{ user_id: string }>(
      `SELECT user_id FROM app_session WHERE id = 1`,
    );
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user || authData.user.id !== session?.user_id) {
      return { success: false, error: 'Your signed-in account could not be verified. Sign in again.' };
    }
    const { data, error } = await supabase.rpc('promote_class_year', {
      p_class_id: classId,
    });
    if (error) return { success: false, error: error.message || 'The class year could not be promoted.' };
    const response = data && typeof data === 'object'
      ? data as Record<string, unknown>
      : null;
    if (response?.success !== true || typeof response.new_year !== 'string') {
      return {
        success: false,
        error: typeof response?.error === 'string'
          ? response.error
          : 'The class year could not be promoted.',
      };
    }
    await fetchMyClassDetails();
    return { success: true, newYear: response.new_year };
  }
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
  if (!IS_DEV_TESTING) {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user || authData.user.id !== session.user_id) {
      return { success: false, error: 'Your signed-in account could not be verified. Sign in again.' };
    }
    const { data, error } = await supabase.rpc('redeem_class_rep_handover_code', {
      p_class_id: classId,
      p_code: code,
    });
    const response = data && typeof data === 'object'
      ? data as Record<string, unknown>
      : null;
    if (error || (response?.status !== 'transferred' && response?.status !== 'already_transferred')) {
      return { success: false, error: 'Rep handover could not be completed. Check the code and class membership.' };
    }
    await withSerializedTransaction(db, async () => {
      await db.runAsync(
        `UPDATE class_members SET role = 'student' WHERE class_id = ? AND role = 'rep'`,
        classId,
      );
      await db.runAsync(
        `UPDATE class_members SET role = 'rep' WHERE class_id = ? AND user_id = ?`,
        classId,
        session.user_id,
      );
      await db.runAsync(
        `UPDATE classes
         SET is_rep = 1, rep_user_id = ?, rep_name = ?, updated_at = ?
         WHERE id = ?`,
        session.user_id,
        session.name,
        new Date().toISOString(),
        classId,
      );
    });
    await fetchMyClassDetails();
    return { success: true };
  }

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

  await withSerializedTransaction(db, async () => {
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
  const db = await getDatabase();
  const session = await db.getFirstAsync<{ user_id: string }>(
    `SELECT user_id FROM app_session WHERE id = 1`
  );
  if (!session) throw new Error('Sign in before issuing a handover code.');
  if (!IS_DEV_TESTING) {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user || authData.user.id !== session.user_id) {
      throw new Error('Your signed-in account could not be verified. Sign in again.');
    }
    const { data: handoverCode, error } = await supabase.rpc('issue_class_rep_handover_code', {
      p_class_id: classId,
    });
    if (error || typeof handoverCode !== 'string') {
      throw new Error('Only this class’s current Rep can issue a handover code.');
    }
    return handoverCode;
  }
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
  if (!IS_DEV_TESTING) {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user || authData.user.id !== session.user_id) {
      throw new Error('Your signed-in account could not be verified. Sign in again.');
    }
    const { error } = await supabase.rpc('leave_class', { p_class_id: classId });
    if (error) throw new Error(error.message || 'Could not leave the class.');
    await fetchMyClassDetails();
    return;
  }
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
  if (!IS_DEV_TESTING) {
    const accessibleClassIds = classes
      .filter((cls) => !classId || cls.id === classId)
      .map((cls) => cls.id);
    const accessibleUnitIds = classes
      .filter((cls) => accessibleClassIds.includes(cls.id))
      .flatMap((cls) => cls.units.map((unit) => unit.id));
    if (accessibleUnitIds.length === 0) return [];
    const { data, error } = await supabase
      .from('class_unit_lesson_history')
      .select('id, class_unit_id, unit_code, changed_by_name, change_summary, changed_at')
      .in('class_unit_id', accessibleUnitIds)
      .order('changed_at', { ascending: false });
    if (error) throw new Error('Could not load timetable history from the server.');
    return (data || []).map((row) => ({
      id: row.id,
      unitId: row.class_unit_id,
      unitCode: row.unit_code,
      lessonId: '',
      changedBy: row.changed_by_name,
      changeSummary: row.change_summary,
      changedAt: row.changed_at,
      summary: row.change_summary,
      editor: row.changed_by_name,
      timestamp: row.changed_at,
    }));
  }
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
  let unit;
  if (IS_DEV_TESTING) {
    unit = await db.getFirstAsync<any>(
      `SELECT u.class_id FROM units u
       JOIN lecturer_invites li ON li.unit_id = u.id
       WHERE u.id = ? AND li.lecturer_user_id = ? AND li.status = 'accepted'`,
      unitId, session.user_id
    );
  } else {
    await assertLecturerUnitAccess(db, unitId);
    unit = await db.getFirstAsync<any>(`SELECT class_id FROM units WHERE id = ?`, unitId);
  }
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
