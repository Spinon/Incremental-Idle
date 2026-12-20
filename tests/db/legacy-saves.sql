-- Synthetic envelope, not a reconstruction of any deployed schema.
-- Defaults keep the minimal authorization matrix independent of client payloads.
alter table public.cloud_saves
  add column save_schema_version integer not null default 1,
  add column game_version text not null default 'synthetic-legacy',
  add column local_save_id text not null default 'synthetic',
  add column local_updated_at timestamptz not null default '2020-01-01T00:00:00Z',
  add column metadata jsonb not null default '{}',
  add column updated_at timestamptz not null default '2020-01-02T00:00:00Z';

update public.cloud_saves set
  local_save_id = 'synthetic:' || user_id || ':' || slot_key,
  updated_at = '2020-01-02T00:00:00.123456Z',
  save_schema_version = case when slot_key = 'legacy' then 1 else 2 end,
  save_data = save_data || jsonb_build_object(
    'schemaVersion', case when slot_key = 'legacy' then 1 else 2 end,
    'appVersion', 'synthetic-legacy',
    'localSaveId', 'synthetic:' || user_id || ':' || slot_key,
    'capturedAt', '2020-01-01T00:00:00Z',
    'lastActiveAt', 1577836800000,
    'entries', jsonb_build_object('synthetic-store-v2', '{"state":{"gold":42},"version":0}'),
    'unknownLegacyField', jsonb_build_object('owner', user_id, 'slot', slot_key,
      'counter', 9007199254740993::bigint,
      'values', jsonb_build_array(null, false, 0, 'opaque'))
  ),
  metadata = jsonb_build_object('source', 'synthetic-legacy',
    'activeClientSessionId', 'synthetic-old-session',
    'activeClientHeartbeatAt', '2020-01-01T00:00:00Z',
    'unknownMetadata', jsonb_build_array(1, null, 'preserve'));
