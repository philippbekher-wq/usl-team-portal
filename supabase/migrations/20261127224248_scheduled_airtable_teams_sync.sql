create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create table public.teams_sync_state (
  id boolean primary key default true check(id),
  status text not null default 'idle' check(status in('idle','running','success','error')),
  run_id uuid,
  lease_until timestamptz,
  started_at timestamptz,
  last_success_at timestamptz,
  last_error text,
  source_records integer not null default 0,
  created_count integer not null default 0,
  updated_count integer not null default 0,
  unchanged_count integer not null default 0,
  skipped_count integer not null default 0
);
comment on table public.teams_sync_state is 'Private status of the automatic Airtable Teams mirror. Only record IDs and team names are mirrored; memberships and feature access are unchanged.';
alter table public.teams_sync_state enable row level security;
revoke all on public.teams_sync_state from public,anon,authenticated;
grant all on public.teams_sync_state to service_role;
insert into public.teams_sync_state(id) values(true);

create function public.teams_sync_claim()
returns uuid language sql volatile security invoker set search_path='' as $$
  update public.teams_sync_state set status='running',run_id=gen_random_uuid(),
    lease_until=now()+interval '2 minutes',started_at=now(),last_error=null
    where id and (lease_until is null or lease_until<now()) returning run_id;
$$;

create function public.teams_sync_apply(p_run uuid,p_rows jsonb,p_source_count integer,p_skipped integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_state public.teams_sync_state;v_added integer;v_updated integer;v_rows integer;v_time timestamptz;
begin
  select * into v_state from public.teams_sync_state where id for update;
  if not found or p_run is null or v_state.run_id is distinct from p_run or v_state.status<>'running' or v_state.lease_until is null or v_state.lease_until<=now() then
    raise exception 'sync_lease_lost' using errcode='40001';
  end if;
  if p_rows is null or jsonb_typeof(p_rows)<>'array' or p_source_count is null or p_skipped is null
    or p_skipped<0 or p_source_count<>jsonb_array_length(p_rows)+p_skipped then
    raise exception 'invalid_snapshot' using errcode='22023';
  end if;
  if exists(select 1 from jsonb_array_elements(p_rows) r where jsonb_typeof(r)<>'object'
    or jsonb_typeof(r->'airtable_rec_id') is distinct from 'string'
    or (r->>'airtable_rec_id')!~'^rec[A-Za-z0-9]{1,77}$'
    or jsonb_typeof(r->'name') is distinct from 'string' or btrim(r->>'name')=''
    or r->>'name'<>btrim(r->>'name')) then
    raise exception 'invalid_snapshot' using errcode='22023';
  end if;
  if exists(select 1 from jsonb_array_elements(p_rows) r group by r->>'airtable_rec_id' having count(*)>1) then
    raise exception 'duplicate_record' using errcode='22023';
  end if;
  select count(*) filter(where t.id is null),count(*) filter(where t.id is not null and t.name is distinct from r.name)
    into v_added,v_updated from jsonb_to_recordset(p_rows) as r(airtable_rec_id text,name text)
    left join public.teams t using(airtable_rec_id);
  insert into public.teams(airtable_rec_id,name)
    select r.airtable_rec_id,r.name from jsonb_to_recordset(p_rows) as r(airtable_rec_id text,name text)
    on conflict(airtable_rec_id) do update set name=excluded.name
    where public.teams.name is distinct from excluded.name;
  v_rows:=jsonb_array_length(p_rows);
  v_time:=clock_timestamp();
  update public.teams_sync_state set status='success',run_id=null,lease_until=null,last_success_at=v_time,last_error=null,
    source_records=p_source_count,created_count=v_added,updated_count=v_updated,unchanged_count=v_rows-v_added-v_updated,skipped_count=p_skipped where id;
  return jsonb_build_object('sourceRecords',p_source_count,'created',v_added,'updated',v_updated,'unchanged',v_rows-v_added-v_updated,'skippedBlankNames',p_skipped,'lastSuccessAt',v_time);
end;
$$;

create function public.teams_sync_fail(p_run uuid,p_error text)
returns void language sql volatile security invoker set search_path='' as $$
  update public.teams_sync_state set status='error',run_id=null,lease_until=null,last_error=left(p_error,200)
    where id and run_id=p_run;
$$;

revoke all on function public.teams_sync_claim() from public,anon,authenticated;
revoke all on function public.teams_sync_apply(uuid,jsonb,integer,integer) from public,anon,authenticated;
revoke all on function public.teams_sync_fail(uuid,text) from public,anon,authenticated;
grant execute on function public.teams_sync_claim() to service_role;
grant execute on function public.teams_sync_apply(uuid,jsonb,integer,integer) to service_role;
grant execute on function public.teams_sync_fail(uuid,text) to service_role;

-- The cron command contains no credentials. The custom worker credential and
-- gateway JWT are loaded from Vault only when the database owner runs the job.
create function public.request_teams_sync()
returns bigint language plpgsql security invoker set search_path='' as $$
declare v_url text;v_key text;v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name='teams_sync_endpoint';
  select decrypted_secret into v_key from vault.decrypted_secrets where name='teams_sync_gateway_key';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name='teams_sync_worker_secret';
  if v_url is null or v_key is null or v_secret is null then raise exception 'teams_sync_not_configured'; end if;
  return net.http_post(url:=v_url,headers:=jsonb_build_object('Content-Type','application/json',
    'Authorization','Bearer '||v_key,'X-Teams-Sync-Secret',v_secret),body:='{}'::jsonb,timeout_milliseconds:=55000);
end;
$$;
revoke all on function public.request_teams_sync() from public,anon,authenticated,service_role;
select cron.schedule('uslpa-teams-sync','* * * * *','select public.request_teams_sync();');
