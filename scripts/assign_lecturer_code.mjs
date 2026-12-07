#!/usr/bin/env node
import { createClient } from '@supabase/supabase-js';
import { stdin, stdout } from 'node:process';

function readHidden(prompt) {
  if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') {
    throw new Error('Run this command in an interactive terminal to keep the lecturer code hidden.');
  }

  stdout.write(prompt);
  stdin.setRawMode(true);
  stdin.resume();

  return new Promise((resolve, reject) => {
    let value = '';
    const finish = (error) => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write('\n');
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk) => {
      for (const character of chunk.toString('utf8')) {
        if (character === '\u0003') {
          finish(new Error('Code entry cancelled.'));
          return;
        }
        if (character === '\r' || character === '\n') {
          finish();
          return;
        }
        if (character === '\u007f' || character === '\b') {
          if (value.length > 0) {
            value = value.slice(0, -1);
            stdout.write('\b \b');
          }
          continue;
        }
        if (character >= ' ') {
          value += character;
          stdout.write('*');
        }
      }
    };
    stdin.on('data', onData);
  });
}

const projectUrl = process.env.SUPABASE_DEVELOPMENT_URL;
const serviceRoleKey = process.env.SUPABASE_DEVELOPMENT_SERVICE_ROLE_KEY;
if (!projectUrl || !serviceRoleKey) {
  throw new Error(
    'Set SUPABASE_DEVELOPMENT_URL and SUPABASE_DEVELOPMENT_SERVICE_ROLE_KEY before assigning a code.'
  );
}

if (new URL(projectUrl).hostname !== 'eqoezxwdafyctumzunqc.supabase.co') {
  throw new Error('Lecturer codes may only be assigned in the Development Supabase project.');
}

const code = (await readHidden('Lecturer access code: ')).trim();
const email = (await readHidden('Assigned lecturer email: ')).trim();
const client = createClient(projectUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const { error } = await client.rpc('assign_lecturer_access_code', {
  p_code: code,
  p_assigned_email: email,
});
if (error) {
  throw new Error('The code could not be assigned. Check the code and email, then try again.');
}
console.log('Lecturer code assigned. Deliver the code to that lecturer through a private channel.');
