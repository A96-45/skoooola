import { getDatabase, getLocalSession } from '../database/LocalDatabase';
import { fetchLecturerInvites } from './UnitRepository';
import { fetchCachedMyClassDetails, fetchMyClassDetails } from './ClassRepository';
import { IS_DEV_TESTING } from '../../config/env';
import { supabase } from '../supabaseClient';
import { syncUserNotifications } from '../NotificationSync';
import type { AlertItem, ClassDetail, GlobalSearchResult } from '../types';

export async function fetchAlerts(): Promise<AlertItem[]> {
  const db = await getDatabase();
  const currentUser = await getLocalSession();
  if (!currentUser) return [];
  await syncUserNotifications(db, currentUser.id);
  let activeUnitIds: Set<string> | null = null;
  if (!IS_DEV_TESTING) {
    const { data: enrollments, error: enrollmentError } = await supabase
      .from('class_unit_enrollments')
      .select('class_unit_id')
      .eq('user_id', currentUser.id)
      .is('revoked_at', null);
    if (!enrollmentError && enrollments) {
      activeUnitIds = new Set(enrollments.map((row) => row.class_unit_id));
    }
  }
  const rows = await db.getAllAsync<any>(
    `SELECT * FROM alerts
     WHERE recipient_user_id = ?
     ORDER BY created_at DESC`,
    currentUser.id
  );
  return rows
    .filter((r) => !r.unit_id || activeUnitIds === null || activeUnitIds.has(r.unit_id))
    .map((r) => ({
    id: r.id,
    unitId: r.unit_id || undefined,
    title: r.title,
    body: r.body,
    createdAt: r.created_at,
    read: !!r.read,
    type: r.type,
    }));
}

export async function markAlertRead(alertId: string): Promise<void> {
  const db = await getDatabase();
  const currentUser = await getLocalSession();
  if (!currentUser) return;
  await db.runAsync(
    `UPDATE alerts SET read = 1
     WHERE id = ? AND recipient_user_id = ?`,
    alertId,
    currentUser.id
  );
  if (!IS_DEV_TESTING && /^[0-9a-f-]{36}$/i.test(alertId)) {
    try {
      await supabase.from('user_notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('id', alertId)
        .eq('recipient_user_id', currentUser.id);
    } catch {
      // Local read state remains available and is reconciled on the next fetch.
    }
  } else if (!IS_DEV_TESTING && alertId.startsWith('invite:')) {
    try {
      const inviteId = alertId.slice('invite:'.length);
      await supabase.from('user_notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('category', 'invite')
        .eq('entity_id', inviteId)
        .eq('recipient_user_id', currentUser.id);
    } catch {
      // The invitation itself remains actionable even if its notification cannot sync.
    }
  }
}

export async function markAllAlertsRead(): Promise<void> {
  const db = await getDatabase();
  const currentUser = await getLocalSession();
  if (!currentUser) return;
  const readAt = new Date().toISOString();
  await db.runAsync(
    `UPDATE alerts SET read = 1 WHERE recipient_user_id = ? AND read = 0`,
    currentUser.id,
  );
  if (!IS_DEV_TESTING) {
    const { error } = await supabase.from('user_notifications')
      .update({ read_at: readAt })
      .eq('recipient_user_id', currentUser.id)
      .is('read_at', null);
    if (error) console.warn('Could not sync read notification state:', error.message);
  }
}

export async function fetchCachedLecturerAlerts(): Promise<AlertItem[] | null> {
  const db = await getDatabase();
  const currentUser = await getLocalSession();
  if (!currentUser || currentUser.role !== 'lecturer') return null;
  await syncUserNotifications(db, currentUser.id);
  const rows = await db.getAllAsync<any>(
    `SELECT * FROM alerts
     WHERE type IN ('lesson_change', 'assignment', 'group', 'announcement', 'assessment', 'resource', 'submission', 'grade', 'system') AND recipient_user_id = ?
     ORDER BY created_at DESC`,
    currentUser.id
  );
  return rows.map((r) => ({
    id: r.id,
    unitId: r.unit_id || undefined,
    title: r.title,
    body: r.body,
    createdAt: r.created_at,
    read: !!r.read,
    type: r.type,
  }));
}

export async function fetchLecturerAlerts(): Promise<AlertItem[]> {
  const db = await getDatabase();
  const currentUser = await getLocalSession();
  if (!currentUser || currentUser.role !== 'lecturer') return [];
  await syncUserNotifications(db, currentUser.id);
  const invites = await fetchLecturerInvites();
  for (const invite of invites) {
    await db.runAsync(
      `INSERT OR IGNORE INTO alerts
         (id, unit_id, title, body, created_at, read, type, recipient_user_id)
       VALUES (?, ?, ?, ?, ?, 0, 'invite', ?)`,
      `invite:${invite.id}`, invite.unitId,
      `Invitation: ${invite.unitCode} · ${invite.unitTitle}`,
      `${invite.invitedBy} invited you to teach ${invite.className} (${invite.university}).`,
      invite.invitedAt, currentUser.id,
    );
  }
  const readInvites = await db.getAllAsync<{ id: string }>(
    `SELECT id FROM alerts WHERE recipient_user_id = ? AND read = 1`, currentUser.id,
  );
  const readInviteIds = new Set(readInvites.map((row) => row.id));
  const inviteAlerts: AlertItem[] = invites.map((inv) => ({
    id: `invite:${inv.id}`,
    unitId: inv.unitId,
    title: `Invitation: ${inv.unitCode} · ${inv.unitTitle}`,
    body: `${inv.invitedBy} invited you to teach ${inv.className} (${inv.university}).`,
    createdAt: inv.invitedAt,
    read: readInviteIds.has(`invite:${inv.id}`),
    type: 'invite',
  }));

  const rows = await db.getAllAsync<any>(
    `SELECT * FROM alerts
     WHERE type IN ('lesson_change', 'assignment', 'group', 'announcement', 'assessment', 'resource', 'submission', 'grade', 'system') AND recipient_user_id = ?
     ORDER BY created_at DESC`,
    currentUser.id
  );
  const systemAlerts: AlertItem[] = rows.map((r) => ({
    id: r.id,
    unitId: r.unit_id || undefined,
    title: r.title,
    body: r.body,
    createdAt: r.created_at,
    read: !!r.read,
    type: r.type,
  }));

  return [...inviteAlerts, ...systemAlerts];
}

type PlannerItem = {
  id: string;
  title: string;
  description: string;
  date: string;
  time: string;
  type: 'lesson' | 'assignment' | 'exam' | 'study';
  unitId?: string;
  unitCode?: string;
};

async function buildPlanner(classes: ClassDetail[]): Promise<PlannerItem[]> {
  const items: PlannerItem[] = [];
  const db = await getDatabase();
  const currentUser = await getLocalSession();
  if (!currentUser) return items;
  const unitIds = classes.flatMap((cls) => cls.units.map((unit) => unit.id));
  if (unitIds.length === 0) return items;
  const placeholders = unitIds.map(() => '?').join(', ');

  const [lessons, assignments, submissions, assessments] = await Promise.all([
    db.getAllAsync<any>(
      `SELECT l.*, u.code, u.title FROM lessons l
       JOIN units u ON u.id = l.unit_id
       WHERE u.id IN (${placeholders})`,
      ...unitIds
    ),
    db.getAllAsync<any>(
      `SELECT * FROM assignments WHERE unit_id IN (${placeholders}) ORDER BY due_date ASC`,
      ...unitIds
    ),
    db.getAllAsync<any>(
      `SELECT * FROM submissions WHERE unit_id IN (${placeholders})`,
      ...unitIds
    ),
    db.getAllAsync<any>(
      `SELECT * FROM assessments WHERE date IS NOT NULL
       AND unit_id IN (${placeholders}) ORDER BY date ASC`,
      ...unitIds
    ),
  ]);
  for (const l of lessons) {
    items.push({
      id: `pl-l-${l.id}`,
      title: `${l.code}: ${l.title}`,
      description: `${l.day} · ${l.venue} (${String(l.status).replace('_', ' ').toUpperCase()})`,
      date: l.day,
      time: `${l.start_time}–${l.end_time}`,
      type: 'lesson',
      unitId: l.unit_id,
      unitCode: l.code,
    });
  }

  for (const a of assignments) {
    const submission = submissions.find((item) => {
      if (item.assignment_id !== a.id) return false;
      if (item.submitter_user_id === currentUser.id) return true;
      const memberIds = JSON.parse(item.members_snapshot_user_ids_json || '[]') as string[];
      return memberIds.includes(currentUser.id);
    });
    const due = new Date(a.due_date);
    if (Number.isNaN(due.getTime())) continue;
    items.push({
      id: `pl-a-${a.id}`,
      title: `Due: ${a.title}`,
      description: `${a.unit_code} · ${a.type === 'group' ? 'Group Work' : 'Individual'}${submission ? ' · Submitted' : ''}`,
      date: due.toISOString().slice(0, 10),
      time: due.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      type: 'assignment',
      unitId: a.unit_id,
      unitCode: a.unit_code,
    });
  }

  for (const ex of assessments) {
    items.push({
      id: `pl-ex-${ex.id}`,
      title: `${ex.unit_code} ${ex.type}`,
      description: `${ex.venue || 'Venue not set'} · ${String(ex.status).replace('_', ' ').toUpperCase()}`,
      date: new Date(ex.date).toISOString().slice(0, 10),
      time: '',
      type: 'exam',
      unitId: ex.unit_id,
      unitCode: ex.unit_code,
    });
  }

  return items;
}

export async function fetchPlanner(): Promise<PlannerItem[]> {
  return buildPlanner(await fetchMyClassDetails());
}

export async function fetchCachedPlanner(): Promise<PlannerItem[] | null> {
  const classes = await fetchCachedMyClassDetails();
  return classes ? buildPlanner(classes) : null;
}

export async function globalSearch(query: string): Promise<GlobalSearchResult[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const pattern = `%${q}%`;
  const prefix = `${q}%`;
  const db = await getDatabase();
  const results: GlobalSearchResult[] = [];
  const classes = await fetchCachedMyClassDetails();
  if (!classes?.length) return results;
  const unitIds = classes.flatMap((cls) => cls.units.map((unit) => unit.id));
  if (unitIds.length === 0) return results;
  const placeholders = unitIds.map(() => '?').join(', ');

  const units = await db.getAllAsync<any>(
    `SELECT u.*, c.name AS class_name, c.university FROM units u
     JOIN classes c ON c.id = u.class_id
     WHERE u.id IN (${placeholders})
       AND (LOWER(u.code) LIKE ? OR LOWER(u.title) LIKE ? OR LOWER(u.description) LIKE ?)
     ORDER BY CASE
       WHEN LOWER(u.code) = ? OR LOWER(u.title) = ? THEN 0
       WHEN LOWER(u.code) LIKE ? OR LOWER(u.title) LIKE ? THEN 1
       ELSE 2
     END, LOWER(u.title) ASC, u.id ASC`,
    ...unitIds, pattern, pattern, pattern, q, q, prefix, prefix
  );
  const resources = await db.getAllAsync<any>(
    `SELECT r.*, u.code AS unit_code FROM unit_resources r
     JOIN units u ON u.id = r.unit_id
     WHERE u.id IN (${placeholders})
       AND (LOWER(r.title) LIKE ? OR LOWER(COALESCE(r.file_name, '')) LIKE ?)
     ORDER BY CASE
       WHEN LOWER(r.title) = ? OR LOWER(COALESCE(r.file_name, '')) = ? THEN 0
       WHEN LOWER(r.title) LIKE ? OR LOWER(COALESCE(r.file_name, '')) LIKE ? THEN 1
       ELSE 2
     END, LOWER(COALESCE(r.file_name, r.title)) ASC, r.id ASC`,
    ...unitIds, pattern, pattern, q, q, prefix, prefix
  );
  const assignments = await db.getAllAsync<any>(
    `SELECT * FROM assignments
     WHERE unit_id IN (${placeholders})
       AND (LOWER(title) LIKE ? OR LOWER(unit_code) LIKE ? OR LOWER(COALESCE(instructions, '')) LIKE ?)
     ORDER BY CASE
       WHEN LOWER(title) = ? OR LOWER(unit_code) = ? THEN 0
       WHEN LOWER(title) LIKE ? OR LOWER(unit_code) LIKE ? THEN 1
       ELSE 2
     END, LOWER(title) ASC, id ASC`,
    ...unitIds, pattern, pattern, pattern, q, q, prefix, prefix
  );
  const assessments = await db.getAllAsync<any>(
    `SELECT * FROM assessments
     WHERE unit_id IN (${placeholders})
       AND (LOWER(type) LIKE ? OR LOWER(unit_code) LIKE ? OR LOWER(COALESCE(venue, '')) LIKE ?)
     ORDER BY CASE
       WHEN LOWER(type) = ? OR LOWER(unit_code) = ? THEN 0
       WHEN LOWER(type) LIKE ? OR LOWER(unit_code) LIKE ? THEN 1
       ELSE 2
     END, LOWER(type) ASC, id ASC`,
    ...unitIds, pattern, pattern, pattern, q, q, prefix, prefix
  );
  for (const u of units) {
    results.push({
      id: `gs-u-${u.id}`,
      kind: 'unit',
      title: `${u.code} · ${u.title}`,
      subtitle: `${u.class_name} · ${u.university}`,
      unitId: u.id,
      unitCode: u.code,
      tab: 'overview',
    });
  }

  for (const r of resources) {
    results.push({
      id: `gs-r-${r.id}`,
      kind: 'resource',
      title: r.file_name || r.title,
      subtitle: `${r.unit_code} · ${r.category}`,
      unitId: r.unit_id,
      unitCode: r.unit_code,
      tab: 'topics_notes',
    });
  }

  for (const a of assignments) {
    results.push({
      id: `gs-a-${a.id}`,
      kind: 'assignment',
      title: a.title,
      subtitle: `${a.unit_code} · Due ${new Date(a.due_date).toLocaleDateString()}`,
      unitId: a.unit_id,
      unitCode: a.unit_code,
      tab: 'assignments',
    });
  }

  for (const ex of assessments) {
    results.push({
      id: `gs-ex-${ex.id}`,
      kind: 'assessment',
      title: `${ex.unit_code} ${ex.type}`,
      subtitle: ex.date ? `${new Date(ex.date).toLocaleDateString()} · ${ex.venue || 'Venue not set'}` : 'Date not set',
      unitId: ex.unit_id,
      unitCode: ex.unit_code,
      tab: 'assessments',
    });
  }

  return results;
}
