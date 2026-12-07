import { getDatabase } from '../database/LocalDatabase';
import { DeviceEventEmitter } from 'react-native';
import { publishAssignmentSubmission, removeLocalSubmissionFiles } from '../repositories/AssignmentRepository';
import { supabase } from '../supabaseClient';
import { getOutboxItems, markOutboxFailed, markOutboxSynced } from './SyncQueue';

/**
 * Processes pending local SQLite outbox mutations against Supabase when authenticated.
 * Keeps SQLite as the immediate source of truth so offline operations never block the UI.
 */
let outboxFlush: Promise<{ synced: number; failed: number }> | null = null;

export async function flushOutboxToSupabase(): Promise<{
  synced: number;
  failed: number;
}> {
  if (outboxFlush) return outboxFlush;
  const activeFlush = flushOutboxOnce().then((result) => {
    if (result.synced > 0) DeviceEventEmitter.emit('skoola:outbox-sync-complete', result);
    return result;
  }).finally(() => { outboxFlush = null; });
  outboxFlush = activeFlush;
  return activeFlush;
}

async function flushOutboxOnce(): Promise<{ synced: number; failed: number }> {
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user?.id;
  if (!userId) {
    return { synced: 0, failed: 0 };
  }

  const db = await getDatabase();
  const pending = await getOutboxItems(db);

  let synced = 0;
  let failed = 0;

  for (const item of pending) {
    try {
      const payload = JSON.parse(item.payload_json || '{}');
      if (item.entity_type === 'class' && item.operation === 'create') {
        const { error } = await supabase.from('classes').upsert({
          id: payload.classId,
          name: `${payload.course} · ${payload.year}`,
          join_code: payload.joinCode,
          university: 'Skola University',
          programme: payload.course,
          year: payload.year,
          semester: 'Semester 1',
          created_by: userId,
        });
        if (error) throw error;
      } else if (item.entity_type === 'class_membership' && payload.joinCode) {
        const { error } = await supabase.rpc('join_class_by_code', {
          p_join_code: payload.joinCode,
        });
        if (error) throw error;
      } else if (item.entity_type === 'lecturer_invite' && payload.inviteId) {
        const { error } = await supabase.rpc('respond_to_class_unit_invite', {
          p_invite_id: payload.inviteId,
          p_accept: Boolean(payload.accept),
        });
        if (error) throw error;
      } else if (item.entity_type === 'assignment' && payload.assignmentId && payload.assignment) {
        const { error } = await supabase.rpc('publish_unit_assignment_notification', {
          p_class_unit_id: payload.unitId,
          p_assignment_id: payload.assignmentId,
          p_payload: payload.assignment,
        });
        if (error) throw error;
      } else if (item.entity_type === 'submission' && item.operation === 'submit') {
        if (!payload.submissionId || !payload.assignmentId || !payload.assignmentTitle || !payload.unitId || !Array.isArray(payload.files)) {
          throw new Error('This queued submission predates file synchronization and must be resubmitted.');
        }
        const receipt = await publishAssignmentSubmission(payload);
        await db.runAsync(
          `UPDATE submissions SET sync_status = 'submitted', submitted_at = ?, attempt_number = ?, offline_delivery = ?, late_submission = ? WHERE id = ?`,
          receipt.submittedAt, receipt.attemptNumber, receipt.offlineDelivery ? 1 : 0,
          receipt.lateSubmission ? 1 : 0, payload.submissionId,
        );
        await removeLocalSubmissionFiles(payload.files);
      } else if (
        item.entity_type === 'grade' && item.operation === 'release' &&
        payload.unitId && payload.submissionId && payload.title && payload.body
      ) {
        const { error } = await supabase.rpc('publish_unit_work_notification', {
          p_class_unit_id: payload.unitId,
          p_event: 'grade',
          p_entity_id: payload.submissionId,
          p_title: payload.title,
          p_body: payload.body,
          p_recipient_user_ids: payload.recipients || [],
        });
        if (error) throw error;
      } else if (
        item.entity_type === 'assessment' && item.operation === 'schedule' &&
        payload.unitId && payload.assessmentId && payload.title && payload.body
      ) {
        const { error } = await supabase.rpc('publish_unit_work_notification', {
          p_class_unit_id: payload.unitId,
          p_event: 'assessment',
          p_entity_id: payload.assessmentId,
          p_title: payload.title,
          p_body: payload.body,
          p_recipient_user_ids: [],
        });
        if (error) throw error;
      }

      await markOutboxSynced(db, item.id);
      synced += 1;
    } catch (error) {
      await markOutboxFailed(db, item.id, error instanceof Error ? error.message : 'Could not sync this item.');
      failed += 1;
    }
  }

  return { synced, failed };
}
