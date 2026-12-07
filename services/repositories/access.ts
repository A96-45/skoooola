import type * as SQLite from 'expo-sqlite';
import { IS_DEV_TESTING } from '../../config/env';
import { supabase } from '../supabaseClient';

export type ActiveAccount = {
  id: string;
  email: string;
  name: string;
  role: 'student' | 'lecturer';
};

export async function getActiveAccount(db: SQLite.SQLiteDatabase): Promise<ActiveAccount | null> {
  return db.getFirstAsync<ActiveAccount>(
    `SELECT u.id, u.email, u.name, u.role
     FROM app_session s JOIN users u ON u.id = s.user_id
     WHERE s.id = 1`
  );
}

export async function assertLecturerUnitAccess(
  db: SQLite.SQLiteDatabase,
  unitId: string
): Promise<ActiveAccount> {
  const account = await getActiveAccount(db);
  if (!account || account.role !== 'lecturer') throw new Error('Sign in with a lecturer account.');
  if (!IS_DEV_TESTING) {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user || authData.user.id !== account.id) {
      throw new Error('Your signed-in account could not be verified. Sign in again.');
    }
    const { data, error } = await supabase
      .from('class_unit_staff')
      .select('class_unit_id')
      .eq('class_unit_id', unitId)
      .eq('user_id', account.id)
      .is('revoked_at', null)
      .maybeSingle();
    if (error || !data) throw new Error('This lecturer account has no access to the unit.');
    return account;
  }
  const invite = await db.getFirstAsync<{ id: string }>(
    `SELECT id FROM lecturer_invites
     WHERE unit_id = ? AND lecturer_user_id = ? AND status = 'accepted'`,
    unitId, account.id
  );
  if (!invite) throw new Error('This lecturer account has no access to the unit.');
  return account;
}

export async function assertStudentUnitAccess(
  db: SQLite.SQLiteDatabase,
  unitId: string
): Promise<ActiveAccount> {
  const account = await getActiveAccount(db);
  if (!account || account.role !== 'student') throw new Error('Sign in with a student account.');
  if (!IS_DEV_TESTING) {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user || authData.user.id !== account.id) {
      throw new Error('Your signed-in account could not be verified. Sign in again.');
    }
    const { data, error } = await supabase
      .from('class_unit_enrollments')
      .select('class_unit_id')
      .eq('class_unit_id', unitId)
      .eq('user_id', account.id)
      .is('revoked_at', null)
      .maybeSingle();
    if (error || !data) throw new Error('This student account is not enrolled in the unit.');
    return account;
  }
  const enrollment = await db.getFirstAsync<{ id: string }>(
    `SELECT ue.id FROM unit_enrollments ue
     JOIN class_members cm ON cm.id = ue.member_id
     WHERE ue.unit_id = ? AND cm.user_id = ?`,
    unitId, account.id
  );
  if (!enrollment) throw new Error('This student account is not enrolled in the unit.');
  return account;
}

export async function assertUnitAccess(
  db: SQLite.SQLiteDatabase,
  unitId: string
): Promise<ActiveAccount> {
  const account = await getActiveAccount(db);
  if (!account) throw new Error('Sign in to access this unit.');
  if (account.role === 'lecturer') return assertLecturerUnitAccess(db, unitId);
  return assertStudentUnitAccess(db, unitId);
}
