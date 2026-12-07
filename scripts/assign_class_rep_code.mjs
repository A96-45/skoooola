#!/usr/bin/env node
import { createClient } from '@supabase/supabase-js';
import { randomBytes } from 'node:crypto';

const projectUrl = process.env.SUPABASE_PRODUCTION_URL;
const serviceRoleKey = process.env.SUPABASE_PRODUCTION_SERVICE_ROLE_KEY;
if (!projectUrl || !serviceRoleKey) {
  throw new Error(
    'Set SUPABASE_PRODUCTION_URL and SUPABASE_PRODUCTION_SERVICE_ROLE_KEY before assigning a code.'
  );
}

if (new URL(projectUrl).hostname !== 'ezvkntmwibfenkadtrmx.supabase.co') {
  throw new Error('This utility only assigns codes in the configured Skola Production project.');
}

const code = randomBytes(16).toString('hex');

const client = createClient(projectUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const { error } = await client.rpc('assign_class_rep_activation_code', {
  p_code: code,
});
if (error) {
  const details = [error.code, error.message, error.details, error.hint]
    .filter(Boolean)
    .join('\n');
  throw new Error(`The code could not be assigned:\n${details}`);
}
console.log(`Class Rep code assigned: ${code}`);
console.log('Deliver the code privately. Only its hash is stored in the database.');
