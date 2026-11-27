-- Run inside a caller-owned BEGIN/ROLLBACK transaction.
do $$
declare
  v_user uuid:=gen_random_uuid();v_team uuid:=gen_random_uuid();v_untouched uuid:=gen_random_uuid();
  v_rec text:='rec'||substr(replace(gen_random_uuid()::text,'-',''),1,14);
  v_new text:='rec'||substr(replace(gen_random_uuid()::text,'-',''),1,14);
  v_run uuid;v_old uuid;v_result jsonb;v_count integer;v_denied boolean;v_updated timestamptz;
begin
  -- Test a fresh lease locally; the caller rolls this state change back too.
  update public.teams_sync_state set status='idle',run_id=null,lease_until=null where id;
  insert into auth.users(id,email,aud,role) values(v_user,'qa-team-sync-'||v_user||'@example.test','authenticated','authenticated');
  insert into public.teams(id,airtable_rec_id,name) values(v_team,v_rec,'QA Original'),(v_untouched,'rec'||substr(replace(v_untouched::text,'-',''),1,14),'QA Keep Supabase Only');
  update public.team_portal_users set team_id=v_team,compensation_overview=true,image_rights_approvals=false where user_id=v_user;
  v_run:=public.teams_sync_claim();
  if v_run is null or public.teams_sync_claim() is not null then raise exception 'Concurrent sync claimed an active lease'; end if;
  v_result:=public.teams_sync_apply(v_run,jsonb_build_array(jsonb_build_object('airtable_rec_id',v_rec,'name','QA Renamed'),jsonb_build_object('airtable_rec_id',v_new,'name','QA Created')),3,1);
  if (v_result->>'created')::integer<>1 or (v_result->>'updated')::integer<>1 or (v_result->>'skippedBlankNames')::integer<>1 then raise exception 'Sync counts are incorrect'; end if;
  if not exists(select 1 from public.teams where id=v_team and name='QA Renamed') then raise exception 'Rename replaced the existing team UUID'; end if;
  if not exists(select 1 from public.team_portal_users where user_id=v_user and team_id=v_team and compensation_overview and not image_rights_approvals and not admin) then raise exception 'Sync changed a membership or its permissions'; end if;
  if not exists(select 1 from public.teams where id=v_untouched) then raise exception 'Supabase-only team was deleted'; end if;
  select updated_at into v_updated from public.teams where id=v_team;
  v_run:=public.teams_sync_claim();
  v_result:=public.teams_sync_apply(v_run,jsonb_build_array(jsonb_build_object('airtable_rec_id',v_rec,'name','QA Renamed'),jsonb_build_object('airtable_rec_id',v_new,'name','QA Created')),2,0);
  if (v_result->>'created')::integer<>0 or (v_result->>'updated')::integer<>0 or (v_result->>'unchanged')::integer<>2 then raise exception 'Repeated sync is not idempotent'; end if;
  if (select updated_at from public.teams where id=v_team) is distinct from v_updated then raise exception 'Unchanged rows were needlessly updated'; end if;
  v_old:=public.teams_sync_claim();
  update public.teams_sync_state set lease_until=now()-interval '1 second' where id;
  v_run:=public.teams_sync_claim();
  v_denied:=false;
  begin perform public.teams_sync_apply(v_old,'[]',0,0); exception when serialization_failure then v_denied:=true; end;
  if not v_denied then raise exception 'An expired worker overwrote a newer run'; end if;
  perform public.teams_sync_fail(v_old,'old_failure');
  if not exists(select 1 from public.teams_sync_state where id and run_id=v_run and status='running') then raise exception 'An old worker cleared a newer lease'; end if;
  perform public.teams_sync_fail(v_run,'fixture_failure');
  if not exists(select 1 from public.teams_sync_state where id and status='error' and last_success_at is not null and last_error='fixture_failure' and run_id is null) then raise exception 'Failed sync lost its last successful status'; end if;
  perform set_config('request.jwt.claim.sub',v_user::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_user,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  v_denied:=false;
  begin perform public.teams_sync_claim(); exception when insufficient_privilege then v_denied:=true; end;
  if not v_denied then raise exception 'A portal user can start privileged sync work'; end if;
  v_denied:=false;
  begin select count(*) into v_count from public.teams_sync_state; exception when insufficient_privilege then v_denied:=true; end;
  if not v_denied then raise exception 'A portal user can access internal worker state'; end if;
  execute 'reset role';
end;
$$;
