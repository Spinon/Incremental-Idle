begin;

create function public.cloud_session_clock()
returns bigint
language sql
stable
security invoker
set search_path = ''
as $$
  select floor(extract(epoch from statement_timestamp()) * 1000)::bigint;
$$;

revoke execute on function public.cloud_session_clock() from public, anon, service_role;
grant execute on function public.cloud_session_clock() to authenticated;

commit;
