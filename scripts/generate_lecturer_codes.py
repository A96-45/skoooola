#!/usr/bin/env python3
"""
Generate cryptographically random one-time Lecturer access codes for Skolar.

Matches Supabase `public.redeem_lecturer_access_code(p_code)` which checks:
    code_hash = extensions.digest(lower(trim(p_code)), 'sha256')

Outputs:
  1. scripts/lecturer_codes.sql          (insert hashes into Development)
  2. scripts/lecturer_codes_private.csv  (keep private; assign then deliver codes)
"""

import argparse
import csv
import hashlib
import os
import secrets

ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # Unambiguous uppercase alphanumeric


def generate_code(raw_length: int) -> str:
    raw = "".join(secrets.choice(ALPHABET) for _ in range(raw_length))
    # Group into 4-character blocks for readability (e.g. ABCD-EFGH-JKLM-NPQR)
    return "-".join(raw[i : i + 4] for i in range(0, len(raw), 4))


def hash_code(code: str) -> str:
    normalized = code.strip().lower().encode("utf-8")
    return hashlib.sha256(normalized).hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate one-time Lecturer codes for Supabase.")
    parser.add_argument("--count", type=int, default=100, help="Number of codes to generate (default: 100)")
    parser.add_argument("--length", type=int, default=16, choices=[16, 32], help="Raw code length: 16 or 32 (default: 16)")
    parser.add_argument("--days", type=int, default=90, help="Expiration window in days (default: 90)")
    args = parser.parse_args()

    out_dir = os.path.dirname(os.path.abspath(__file__))
    sql_path = os.path.join(out_dir, "lecturer_codes.sql")
    csv_path = os.path.join(out_dir, "lecturer_codes_private.csv")

    seen = set()
    rows = []
    while len(rows) < args.count:
        code = generate_code(args.length)
        if code in seen:
            continue
        seen.add(code)
        rows.append((len(rows) + 1, code, hash_code(code)))

    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["index", "plaintext_code", "sha256_hex"])
        writer.writerows(rows)

    with open(sql_path, "w", encoding="utf-8") as f:
        f.write("-- Insert these unused, unassigned codes into Development before assigning them.\n")
        f.write("-- Only SHA-256 hashes are stored in public.lecturer_access_codes.\n\n")
        f.write("-- Do not deliver a code until scripts/assign_lecturer_code.mjs assigns its recipient.\n\n")
        f.write("INSERT INTO public.lecturer_access_codes (code_hash, expires_at)\nVALUES\n")
        values = [
            f"  (decode('{digest}', 'hex'), now() + interval '{args.days} days')"
            for _, _, digest in rows
        ]
        f.write(",\n".join(values))
        f.write("\nON CONFLICT (code_hash) DO NOTHING;\n")

    print(f"Generated {len(rows)} unique {args.length}-char lecturer codes.")
    print(f"  SQL (for Supabase): {sql_path}")
    print(f"  CSV (keep private): {csv_path}")


if __name__ == "__main__":
    main()
