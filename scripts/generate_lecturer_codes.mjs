#!/usr/bin/env node
/**
 * Generate 100 cryptographically random one-time Lecturer access codes for Skolar.
 * Mirrors scripts/generate_lecturer_codes.py for environments without Python installed.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const COUNT = 100;
const RAW_LENGTH = 16;
const DAYS = 90;

function generateCode(len) {
  let raw = '';
  for (let i = 0; i < len; i++) {
    raw += ALPHABET[crypto.randomInt(0, ALPHABET.length)];
  }
  return raw.match(/.{1,4}/g).join('-');
}

function hashCode(code) {
  return crypto
    .createHash('sha256')
    .update(code.trim().toLowerCase(), 'utf8')
    .digest('hex');
}

const dir = path.dirname(fileURLToPath(import.meta.url));
const sqlPath = path.join(dir, 'lecturer_codes.sql');
const csvPath = path.join(dir, 'lecturer_codes_private.csv');

const seen = new Set();
const rows = [];
while (rows.length < COUNT) {
  const code = generateCode(RAW_LENGTH);
  if (seen.has(code)) continue;
  seen.add(code);
  rows.push([rows.length + 1, code, hashCode(code)]);
}

const csvLines = ['index,plaintext_code,sha256_hex', ...rows.map((r) => r.join(','))];
fs.writeFileSync(csvPath, csvLines.join('\n') + '\n', 'utf8');

const sqlValues = rows
  .map(([, , digest]) => `  (decode('${digest}', 'hex'), now() + interval '${DAYS} days')`)
  .join(',\n');
const sqlContent =
  `-- Insert these unused, unassigned codes into Development before assigning them.\n` +
  `-- Only SHA-256 hashes are stored in public.lecturer_access_codes.\n` +
  `-- Do not deliver a code until scripts/assign_lecturer_code.mjs assigns its recipient.\n\n` +
  `INSERT INTO public.lecturer_access_codes (code_hash, expires_at)\nVALUES\n` +
  `${sqlValues}\nON CONFLICT (code_hash) DO NOTHING;\n`;
fs.writeFileSync(sqlPath, sqlContent, 'utf8');

console.log(`Generated ${rows.length} unique ${RAW_LENGTH}-char lecturer codes.`);
console.log(`  SQL (for Supabase): ${sqlPath}`);
console.log(`  CSV (keep private): ${csvPath}`);
