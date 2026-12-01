import type * as SQLite from 'expo-sqlite';
import type { UnitGroupSet } from '../types';

export async function getCurrentUnitGroup(
  db: SQLite.SQLiteDatabase,
  unitId: string,
  userId: string,
  assignmentId?: string
): Promise<UnitGroupSet['groups'][number] | null> {
  const rows = await db.getAllAsync<{ groups_json: string; assignment_id: string | null }>(
    `SELECT groups_json, assignment_id FROM unit_group_sets
     WHERE unit_id = ? AND published = 1
       AND (? IS NULL OR assignment_id = ? OR assignment_id IS NULL)
     ORDER BY CASE WHEN assignment_id = ? THEN 0 ELSE 1 END, rowid DESC`,
    unitId, assignmentId || null, assignmentId || null, assignmentId || null
  );
  for (const row of rows) {
    const groups = JSON.parse(row.groups_json || '[]') as UnitGroupSet['groups'];
    const group = groups.find((candidate) => candidate.memberUserIds?.includes(userId));
    if (group) return group;
  }
  return null;
}

export async function ensureGroupWorkspace(
  db: SQLite.SQLiteDatabase,
  unitId: string,
  group: UnitGroupSet['groups'][number]
): Promise<void> {
  const leaderName = group.leaderName || group.members[0];
  if (!leaderName) throw new Error('Group has no members to assign as leader.');
  await db.runAsync(
    `INSERT OR IGNORE INTO group_workspaces_scoped
       (group_id, unit_id, leader_user_id, leader_name)
     VALUES (?, ?, ?, ?)`,
    group.id, unitId, group.leaderUserId || null, leaderName
  );
}
