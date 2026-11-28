-- Run after the migration in the same BEGIN/ROLLBACK transaction.
do $$
declare
  v_actor uuid:=gen_random_uuid(); v_user uuid:=gen_random_uuid(); v_other uuid:=gen_random_uuid();
  v_team uuid:=gen_random_uuid(); v_a uuid:=gen_random_uuid(); v_b uuid:=gen_random_uuid();
  v_club uuid:=gen_random_uuid(); v_created timestamptz; v_before jsonb; v_after jsonb;
begin
  insert into auth.users(id,email) values
    (v_actor,'league-admin-'||v_actor||'@example.test'),
    (v_user,'league-user-'||v_user||'@example.test'),
    (v_other,'league-other-'||v_other||'@example.test');
  insert into public.teams(id,airtable_rec_id,name) values(v_team,'rec'||left(replace(v_team::text,'-',''),14),'Rollback-only league test');
  update public.team_portal_users set admin=true where user_id=v_actor;
  update public.team_portal_users set admin=true,team_id=v_team,compensation_overview=true,image_rights_approvals=true where user_id=v_user;
  select to_jsonb(p) into v_before from public.team_portal_users p where user_id=v_user;
  insert into public.approvals_organizations(id,name,org_code,organization_type,team_airtable_rec_id) values
    (v_a,'Rollback League A','Q'||upper(left(replace(v_a::text,'-',''),4)),'league',null),
    (v_b,'Rollback League B','Q'||upper(left(replace(v_b::text,'-',''),4)),'league',null),
    (v_club,'Rollback Club','Q'||upper(left(replace(v_club::text,'-',''),4)),'club','rec'||left(replace(v_team::text,'-',''),14));
  begin
    perform public.team_portal_admin_save_league_rep(v_other,v_user,v_a,'Unauthorized',true,null);
    raise exception 'Ordinary caller unexpectedly managed memberships';
  exception when insufficient_privilege then null; end;
  begin
    perform public.team_portal_admin_save_league_rep(v_actor,v_user,v_club,'Wrong organization',true,null);
    raise exception 'Club accepted as league';
  exception when invalid_parameter_value then null; end;
  perform public.team_portal_admin_save_league_rep(v_actor,v_user,v_a,'Original',true,null);
  select created_at into v_created from public.approvals_league_reps where user_id=v_user and organization_id=v_a;
  begin
    perform public.team_portal_admin_save_league_rep(v_actor,v_user,v_b,'Silent transfer',true,null);
    raise exception using errcode='XX000',message='A new grant silently transferred active access';
  exception when raise_exception then
    if sqlerrm<>'league_already_active' then raise; end if;
  end;
  -- An audit failure must roll back both sides of the league transfer.
  execute format('alter table public.team_portal_admin_audit add constraint league_test_audit_failure check(subject_id<>%L::uuid) not valid',v_user);
  begin
    perform public.team_portal_admin_save_league_rep(v_actor,v_user,v_b,'Transfer rollback',true,v_a);
    raise exception 'Audit failure did not abort the transfer';
  exception when check_violation then null; end;
  if not exists(select 1 from public.approvals_league_reps where user_id=v_user and organization_id=v_a and is_active)
    or exists(select 1 from public.approvals_league_reps where user_id=v_user and organization_id=v_b) then
    raise exception 'Failed transaction left a partial transfer';
  end if;
  alter table public.team_portal_admin_audit drop constraint league_test_audit_failure;
  perform public.team_portal_admin_save_league_rep(v_actor,v_user,v_b,'Transferred',true,v_a);
  if public.approvals_league_org_id_for_user(v_user) is distinct from v_b then raise exception 'Transfer did not resolve destination'; end if;
  if (select count(*) from public.approvals_league_reps where user_id=v_user and is_active)<>1 then raise exception 'Active league uniqueness failed'; end if;
  perform public.team_portal_admin_save_league_rep(v_actor,v_user,v_b,'Renamed',false,v_b);
  if public.approvals_league_org_id_for_user(v_user) is not null then raise exception 'Deactivation retained access'; end if;
  perform public.team_portal_admin_save_league_rep(v_actor,v_user,v_a,'Reactivated',true,v_a);
  if (select created_at from public.approvals_league_reps where user_id=v_user and organization_id=v_a) is distinct from v_created then raise exception 'Reactivation replaced creation timestamp'; end if;
  select to_jsonb(p) into v_after from public.team_portal_users p where user_id=v_user;
  if v_before is distinct from v_after then raise exception 'League management changed team permissions'; end if;
  if (select count(*) from public.team_portal_admin_audit where subject_id=v_user)<>4 then raise exception 'Membership changes were not audited exactly once'; end if;
  if has_function_privilege('authenticated','public.team_portal_admin_save_league_rep(uuid,uuid,uuid,text,boolean,uuid)','EXECUTE')
    or has_function_privilege('anon','public.team_portal_admin_save_league_rep(uuid,uuid,uuid,text,boolean,uuid)','EXECUTE') then raise exception 'Membership RPC is exposed to browsers'; end if;
end;
$$;
select 'league membership transaction checks passed' as result;
