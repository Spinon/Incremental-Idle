import { readFile, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { snapshot, verifyRollback } from './rollback.mjs';

// Resolve the temporary installation explicitly, never install into the repo.
if (!process.env.PGLITE_DEPS) throw new Error('Set PGLITE_DEPS to the temporary npm prefix');
const require = createRequire(resolve(process.env.PGLITE_DEPS, 'package.json'));
const { PGlite } = require('@electric-sql/pglite');
const db = new PGlite(); // In-memory only: no URL, credentials or remote access.
const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
try {
  await db.exec(await read('./fixture.sql'));
  await db.exec(await read('./legacy-saves.sql'));
  const files = await readdir(new URL('../../supabase/migrations/', import.meta.url));
  const migrations = files.filter((name) => name.endsWith('_sandbox_slot_authorization.sql'));
  assert.equal(migrations.length, 1, 'Expected one authorization migration');
  const before = await snapshot(db);
  const backup = await db.dumpDataDir();
  const committed = await verifyRollback(db, await read(`../../supabase/migrations/${migrations[0]}`));

  const restored = new PGlite({ loadDataDir: backup });
  try {
    assert.deepEqual(await snapshot(restored), before, 'Restore must match the full pre-migration snapshot');
  } finally {
    await restored.close();
  }
  assert.deepEqual(await snapshot(db), committed, 'Restoring a copy must leave the committed database intact');
  console.log('PASS: dumpDataDir/loadDataDir restores 18 pre-migration saves and catalog; original retains committed state');

  await db.exec(await read('./authorization.sql'));
  assert.deepEqual(await snapshot(db), committed, 'Authorization suite rollback preserves all saves and catalog');
  console.log('PASS: authorization matrix, ACLs, restrictive policies, revocation');
  console.log('PASS: authorization suite rollback restores 18 full synthetic envelopes and catalog');
  await db.exec(await read('./contract-limits.sql'));
  assert.deepEqual(await snapshot(db), committed, 'Contract counterexamples must leave no changes');
  console.log('PASS: clone duplicate 23505; content, lock and allowed-slot limits; rollback restores baseline');
  for (const suffix of ['cloud_session_clock', 'sandbox_operations']) {
    const matches = files.filter(name => name.endsWith('_' + suffix + '.sql'));
    assert.equal(matches.length, 1, suffix);
    await db.exec(await read('../../supabase/migrations/' + matches[0]));
  }
  const guard = await read('../../supabase/migrations/20261231050000_inventory_stacks.sql')
  const checkGuard = async () => (await db.query(`select pg_get_functiondef(p.oid) as definition
    from pg_proc p where p.oid in (to_regprocedure('public.manage_sandbox(text,text,timestamptz)'),
    to_regprocedure('ii_private.guard_inventory_version()')) order by p.proname`)).rows
  const prior = await checkGuard()
  const original = await snapshot(db)
  await db.exec(guard.replace(/commit;\s*$/, 'rollback;'))
  assert.deepEqual(await snapshot(db), original)
  assert.deepEqual(await checkGuard(), prior)
  await db.exec(guard)
  const guarded = await checkGuard()
  assert.equal(guarded.length, 2)
  const upgraded = await snapshot(db)
  assert.deepEqual(upgraded.saves, original.saves)
  await db.exec(guard)
  assert.deepEqual(await checkGuard(), guarded)
  assert.deepEqual(await snapshot(db), upgraded)
  await db.exec(await read('./inventory-stacks.sql'))
  assert.deepEqual(await snapshot(db), upgraded)
  console.log('PASS: v2/v3 upgrade, stale CAS, downgrade guard, metadata, sandbox clone, repeat and rollback')
  await db.exec(await read('./sandbox-clients.sql'));
  console.log('PASS: session clock, direct tester/admin tools, OAuth denial without audit');
  console.log((await db.query('select version()')).rows[0].version);
} finally {
  await db.close();
}
