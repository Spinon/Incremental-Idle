import assert from 'node:assert/strict';

// Compare logical rows and catalog definitions, not OIDs or physical storage.
export async function snapshot(db) {
  const queries = {
    // Keep the full row in PostgreSQL text form: JS numbers and Dates lose precision.
    saves: `select local_save_id, slot_key, save_data->>'preserve' as marker,
      to_jsonb(s)::text as envelope from public.cloud_saves s order by user_id, slot_key`,
    tables: `select relname, relrowsecurity, relforcerowsecurity,
      relacl::text as acl from pg_class where relnamespace = 'public'::regnamespace
      and relkind = 'r' order by relname`,
    columns: `select table_name, column_name, ordinal_position, data_type,
      is_nullable, column_default from information_schema.columns
      where table_schema = 'public' order by table_name, ordinal_position`,
    constraints: `select c.relname, con.conname, pg_get_constraintdef(con.oid) as definition
      from pg_constraint con join pg_class c on c.oid = con.conrelid
      where c.relnamespace = 'public'::regnamespace order by c.relname, con.conname`,
    policies: `select * from pg_policies where schemaname = 'public'
      order by tablename, policyname`,
  };
  const result = {};
  for (const [key, sql] of Object.entries(queries)) result[key] = (await db.query(sql)).rows;
  if (result.tables.some(row => row.relname === 'game_roles')) {
    result.roles = (await db.query('select * from public.game_roles order by user_id')).rows;
  }
  return result;
}

export async function verifyRollback(db, migration) {
  // The checked-in file is never edited. Only its final transaction terminator
  // is substituted in memory; fail closed if that wrapper changes.
  assert.match(migration, /^begin;\s/i);
  assert.equal((migration.match(/^commit;\s*$/gim) ?? []).length, 1);
  assert.match(migration, /\bcommit;\s*$/i);
  const uncommitted = migration.replace(/\bcommit;\s*$/i, '');
  const before = await snapshot(db);
  assert.equal(before.saves.length, 18);
  assert.equal(new Set(before.saves.map(row => row.local_save_id)).size, 18);
  assert.equal(before.saves.filter(row => ['legacy', 'sandbox-4'].includes(row.slot_key)).length, 6);
  assert.ok(before.saves.every(row => row.marker === 'original'));

  await db.exec(uncommitted);
  const pending = await snapshot(db);
  assert.notDeepEqual(pending.policies, before.policies);
  assert.deepEqual(pending.saves, before.saves);
  await db.exec('rollback;');
  assert.deepEqual(await snapshot(db), before, 'Explicit rollback restores data and catalog');
  console.log('PASS: pre-commit explicit rollback restores 18 saves, schema, ACLs and policies');

  await db.exec(uncommitted);
  const changed = await db.query(`update public.cloud_saves set save_data = '{}'
    where slot_key = 'legacy' returning local_save_id`);
  assert.equal(changed.rows.length, 3, 'Exercise rollback of legacy writes alongside DDL');
  await assert.rejects(db.exec('select 1 / 0; commit;'), { code: '22012' });
  await assert.rejects(db.query('select 1'), { code: '25P02' });
  await db.exec('rollback;');
  assert.deepEqual(await snapshot(db), before, 'Late failure restores data and catalog');
  console.log('PASS: late failure (22012, 25P02) + rollback restores 3 overwritten legacy saves and catalog');

  await db.exec(migration);
  const committed = await snapshot(db);
  assert.deepEqual(committed.roles, [], 'Migration must not assign privileges to legacy owners');
  assert.deepEqual(committed.saves, before.saves);
  assert.deepEqual(committed.columns.filter(row => row.table_name === 'cloud_saves'), before.columns);
  assert.deepEqual(committed.constraints.filter(row => row.relname === 'cloud_saves'), before.constraints);
  assert.notDeepEqual(committed.policies, before.policies);
  // A new transaction cannot undo a previous transaction's committed DDL.
  await db.exec('begin; rollback;');
  assert.deepEqual(await snapshot(db), committed, 'Rollback after commit does not undo migration');
  await db.exec('rollback;');
  assert.deepEqual(await snapshot(db), committed, 'Bare rollback after commit also does not undo migration');
  console.log('PASS: committed migration preserves 18 full envelopes; later rollback cannot reverse it');
  return committed;
}
