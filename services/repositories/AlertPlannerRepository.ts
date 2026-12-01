import { getDatabase, getLocalSession } from '../database/LocalDatabase';
import { fetchLecturerInvites } from './UnitRepository';
import { fetchMyClassDetails } from './ClassRepository';
import type { AlertItem, GlobalSearchResult } from '../types';

export async function fetchAlerts(): Promise<AlertItem[]> {
  const db = await getDatabase();
  const currentUser = await getLocalSession();
  if (!currentUser) return [];
  const rows = await db.getAllAsync<any>(
    `SELECT * FROM alerts
     WHERE recipient_user_id = ?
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
}

export async function fetchLecturerAlerts(): Promise<AlertItem[]> {
  const db = await getDatabase();
  const currentUser = await getLocalSession();
  if (!currentUser || currentUser.role !== 'lecturer') return [];
  const invites = await fetchLecturerInvites();
  const inviteAlerts: AlertItem[] = invites.map((inv) => ({
    id: `inv-alert-${inv.id}`,
    unitId: inv.unitId,
    title: `Invitation: ${inv.unitCode} · ${inv.unitTitle}`,
    body: `${inv.invitedBy} invited you to teach ${inv.className} (${inv.university}).`,
    createdAt: inv.invitedAt,
    read: false,
    type: 'announcement',
  }));

  const rows = await db.getAllAsync<any>(
    `SELECT * FROM alerts
     WHERE type IN ('lesson_change', 'assignment', 'group') AND recipient_user_id = ?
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

export async function fetchPlanner(): Promise<
  Array<{
    id: string;
    title: string;
    description: string;
    date: string;
    time: string;
    type: 'lesson' | 'assignment' | 'exam' | 'study';
    unitId?: string;
    unitCode?: string;
  }>
> {
  const items: Array<{
    id: string;
    title: string;
    description: string;
    date: string;
    time: string;
    type: 'lesson' | 'assignment' | 'exam' | 'study';
    unitId?: string;
    unitCode?: string;
  }> = [];
  const db = await getDatabase();
  const currentUser = await getLocalSession();
  if (!currentUser) return items;
  const classes = await fetchMyClassDetails();
  const unitIds = classes.flatMap((cls) => cls.units.map((unit) => unit.id));
  if (unitIds.length === 0) return items;
  const placeholders = unitIds.map(() => '?').join(', ');

  const lessons = await db.getAllAsync<any>(
    `SELECT l.*, u.code, u.title FROM lessons l
     JOIN units u ON u.id = l.unit_id
     WHERE u.id IN (${placeholders})`,
    ...unitIds
  );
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

  const assignments = await db.getAllAsync<any>(
    `SELECT * FROM assignments WHERE unit_id IN (${placeholders}) ORDER BY due_date ASC`,
    ...unitIds
  );
  const submissions = await db.getAllAsync<any>(
    `SELECT * FROM submissions WHERE unit_id IN (${placeholders})`,
    ...unitIds
  );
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

  const assessments = await db.getAllAsync<any>(
    `SELECT * FROM assessments WHERE date IS NOT NULL
     AND unit_id IN (${placeholders}) ORDER BY date ASC`,
    ...unitIds
  );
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

export async function globalSearch(query: string): Promise<GlobalSearchResult[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const pattern = `%${q}%`;
  const db = await getDatabase();
  const results: GlobalSearchResult[] = [];
  const classes = await fetchMyClassDetails();
  const unitIds = classes.flatMap((cls) => cls.units.map((unit) => unit.id));
  if (unitIds.length === 0) return results;
  const placeholders = unitIds.map(() => '?').join(', ');

  const units = await db.getAllAsync<any>(
    `SELECT u.*, c.name AS class_name, c.university FROM units u
     JOIN classes c ON c.id = u.class_id
     WHERE u.id IN (${placeholders})
       AND (LOWER(u.code) LIKE ? OR LOWER(u.title) LIKE ? OR LOWER(u.description) LIKE ?)`,
    ...unitIds, pattern, pattern, pattern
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

  const resources = await db.getAllAsync<any>(
    `SELECT r.*, u.code AS unit_code FROM unit_resources r
     JOIN units u ON u.id = r.unit_id
     WHERE u.id IN (${placeholders})
       AND (LOWER(r.title) LIKE ? OR LOWER(COALESCE(r.file_name, '')) LIKE ?)`,
    ...unitIds, pattern, pattern
  );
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

  const assignments = await db.getAllAsync<any>(
    `SELECT * FROM assignments
     WHERE unit_id IN (${placeholders})
       AND (LOWER(title) LIKE ? OR LOWER(unit_code) LIKE ? OR LOWER(COALESCE(instructions, '')) LIKE ?)`,
    ...unitIds, pattern, pattern, pattern
  );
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

  const assessments = await db.getAllAsync<any>(
    `SELECT * FROM assessments
     WHERE unit_id IN (${placeholders})
       AND (LOWER(type) LIKE ? OR LOWER(unit_code) LIKE ? OR LOWER(COALESCE(venue, '')) LIKE ?)`,
    ...unitIds, pattern, pattern, pattern
  );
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
