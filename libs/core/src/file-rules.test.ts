import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { MAX_NAME_LENGTH, SERVER_RECORDED, STORAGE_TYPES, isServerRecorded } from './file-rules';
import { HOSTED_PROVIDERS } from './stored-path';
import { CHUNK_SIZE, MAX_PIECES_PER_FILE } from './ai';

/* SQL cannot import a constant, so the migrations write these a second time,
   and this is what notices when the two stop agreeing. */
const migration = (name: string) =>
  readFileSync(new URL(`../../../migrations/${name}`, import.meta.url), 'utf8');

/** The quoted words of the first SQL list `marker` captures. */
function quotedIn(sql: string, marker: RegExp): string[] {
  const list = marker.exec(sql)?.[1];
  if (list === undefined) throw new Error(`nothing matches ${marker} in the migration`);
  return [...list.matchAll(/'([^']+)'/g)].map((match) => match[1] ?? '');
}

describe('what a row may say, in the database and in the code', () => {
  const rows = migration('018_constrain_file_rows.sql');

  it('names the same providers', () => {
    expect(quotedIn(rows, /storage_type IN \(([^)]*)\)/)).toEqual([...STORAGE_TYPES]);
  });

  it('allows names of the same length, for files and for folders', () => {
    const limits = [...rows.matchAll(/char_length\(name\) BETWEEN 1 AND (\d+)/g)].map((match) =>
      Number(match[1])
    );
    expect(limits).toEqual([MAX_NAME_LENGTH, MAX_NAME_LENGTH]);
  });
});

describe('the providers the quota counts', () => {
  const quota = migration('007_enforce_storage_quota.sql');

  it('are the hosted ones, in the trigger and in its recount', () => {
    expect(quotedIn(quota, /HOSTED CONSTANT TEXT\[\] := ARRAY\[([^\]]*)\]/)).toEqual([
      ...HOSTED_PROVIDERS,
    ]);
    expect(quotedIn(quota, /storage_type IN \(([^)]*)\)/)).toEqual([...HOSTED_PROVIDERS]);
  });

  it('are providers a row may name', () => {
    for (const hosted of HOSTED_PROVIDERS) expect(STORAGE_TYPES).toContain(hosted);
  });
});

describe('the rows only a server writes', () => {
  const confirmed = migration('020_server_records_hosted_uploads.sql');

  it('are the ones the browser may not insert, in the policy and in the code', () => {
    const browser = quotedIn(confirmed, /storage_type IN \(([^)]*)\)/);
    expect([...browser, ...SERVER_RECORDED].sort()).toEqual([...STORAGE_TYPES].sort());
    for (const provider of SERVER_RECORDED) expect(browser).not.toContain(provider);
  });

  it('are hosted, and every hosted provider is weighed by someone', () => {
    for (const provider of SERVER_RECORDED) expect(HOSTED_PROVIDERS).toContain(provider);
    const weighedByTheDatabase = HOSTED_PROVIDERS.filter((p) => !isServerRecorded(p));
    expect(weighedByTheDatabase).toEqual(['supabase_storage']);
    expect(confirmed).toMatch(/NEW\.storage_type = 'supabase_storage'/);
  });
});

describe('the trigger that weighs a stored file (020, 031)', () => {
  /* 020 revoked EXECUTE from PUBLIC only, and the project's default
     privileges grant it to these roles by name (AGENTS.md). */
  it('is executable by neither role a browser runs as', () => {
    expect(migration('031_erase_claims_and_revoke_weighing.sql')).toContain(
      'REVOKE EXECUTE ON FUNCTION public.weigh_stored_file() FROM anon, authenticated;'
    );
  });
});

describe('the nightly reconciliation (021)', () => {
  const night = migration('021_reconcile_hosted_storage.sql');
  const quotaFunction = (sql: string) =>
    /CREATE OR REPLACE FUNCTION public\.enforce_storage_quota\(\)[\s\S]*?\n\$\$;/.exec(sql)?.[0];

  it('counts the hosted providers, in the trigger it replaces and in its recount', () => {
    const lists = [...night.matchAll(/HOSTED CONSTANT TEXT\[\] := ARRAY\[([^\]]*)\]/g)].map(
      (match) => [...(match[1] ?? '').matchAll(/'([^']+)'/g)].map((word) => word[1])
    );
    expect(lists).toEqual([[...HOSTED_PROVIDERS], [...HOSTED_PROVIDERS]]);
  });

  /* 021 writes 007's trigger out again to change one condition. Anything
     else that differs is a change nobody meant. */
  it('keeps the quota trigger 007 wrote, but for refusing on UPDATE', () => {
    const before = quotaFunction(migration('007_enforce_storage_quota.sql'));
    const after = quotaFunction(night)
      ?.replace(/ {4}-- On INSERT only \(021\)\.[\s\S]*?refused\.\n/, '')
      .replace("IF TG_OP = 'INSERT' AND v_delta > 0", 'IF v_delta > 0');

    expect(before).toBeDefined();
    expect(after).toBe(before);
    expect(night).toContain("IF TG_OP = 'INSERT' AND v_delta > 0 AND v_used + v_delta > v_limit");
  });

  it('lets only the service role call what it adds', () => {
    for (const fn of ['reconcile_storage_bucket(TIMESTAMPTZ)', 'reconcile_bytes_used(BOOLEAN)']) {
      expect(night).toContain(
        `REVOKE ALL ON FUNCTION public.${fn} FROM PUBLIC, anon, authenticated;`
      );
      expect(night).toContain(`GRANT EXECUTE ON FUNCTION public.${fn} TO service_role;`);
    }
  });
});

describe('the pieces of a file (022)', () => {
  const pieces = migration('022_add_file_chunks.sql');

  it('are no longer than the cut makes them, and no more than a file may have', () => {
    expect(pieces).toContain(`CHECK (char_length(content) BETWEEN 1 AND ${CHUNK_SIZE})`);
    expect(pieces).toContain(`CHECK (chunk_index >= 0 AND chunk_index < ${MAX_PIECES_PER_FILE})`);
  });

  it('are read by their owner, written by the server, and searched by the caller alone', () => {
    expect(pieces).toContain('FOR SELECT USING ((SELECT auth.uid()) = user_id)');
    expect(pieces).toContain('REVOKE ALL ON public.file_chunks FROM PUBLIC, anon, authenticated;');
    expect(pieces).toContain('GRANT SELECT ON public.file_chunks TO authenticated;');
    expect(pieces).toContain('GRANT ALL ON public.file_chunks TO service_role;');
    expect(pieces).toMatch(
      /FROM PUBLIC, anon, service_role;\nGRANT EXECUTE ON FUNCTION public\.match_chunks\([^)]*\) TO authenticated;/
    );
    expect(pieces).not.toMatch(/SECURITY DEFINER/);
  });

  it('go with their file, and belong to its owner', () => {
    expect(pieces).toContain(
      'FOREIGN KEY (file_id, user_id) REFERENCES public.files (id, user_id) ON DELETE CASCADE'
    );
    expect(pieces).toContain(
      'ALTER TABLE public.files ADD CONSTRAINT files_id_user_id_key UNIQUE (id, user_id);'
    );
  });
});
