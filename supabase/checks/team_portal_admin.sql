-- Rollback-only administrator authorization checks. No emails are dispatched.
do $$
declare
  v_admin uuid:=gen_random_uuid(); v_normal uuid:=gen_random_uuid(); v_subject uuid:=gen_random_uuid();
  v_team uuid:=gen_random_uuid(); v_other uuid:=gen_random_uuid(); v_org uuid:=gen_random_uuid();
  v_rec text:='rec'||substr(replace(gen_random_uuid()::text,'-',''),1,14);
  v_denied boolean; v_count integer; v_saved jsonb;
begin
  insert into auth.users(id,email,aud,role,raw_user_meta_data) values
    (v_admin,'qa-portal-admin-'||v_admin||'@example.test','authenticated','authenticated','{}'),
    (v_normal,'qa-portal-normal-'||v_normal||'@example.test','authenticated','authenticated','{"admin":true}'),
    (v_subject,'qa-portal-subject-'||v_subject||'@example.test','authenticated','authenticated','{}');
  if exists(select 1 from public.team_portal_users where user_id in(v_admin,v_normal,v_subject) and admin) then
    raise exception 'New accounts or user metadata granted administrator status';
  end if;
  insert into public.teams(id,name,airtable_rec_id) values
    (v_team,'QA Administrator Club',v_rec),
    (v_other,'QA Other Club','rec'||substr(replace(gen_random_uuid()::text,'-',''),1,14));
  insert into public.approvals_organizations(id,name,org_code,team_airtable_rec_id)
    values(v_org,'QA Administrator Club','Q'||upper(substr(replace(v_org::text,'-',''),1,4)),v_rec);
  update public.team_portal_users set admin=true,team_id=v_team where user_id=v_admin;
  v_denied:=false;
  begin
    perform public.team_portal_admin_save_user(v_normal,v_subject,v_other,true,true);
  exception when insufficient_privilege then v_denied:=true;
  end;
  if not v_denied then raise exception 'A non-administrator saved another user'; end if;
  v_saved:=public.team_portal_admin_save_user(v_admin,v_subject,v_other,true,false);
  if (v_saved->>'admin')::boolean or (v_saved->>'team_id')::uuid is distinct from v_other
    or not (v_saved->>'compensation_overview')::boolean or (v_saved->>'image_rights_approvals')::boolean then
    raise exception 'Administrator user management changed fields beyond the requested feature/team choices';
  end if;
  if not exists(select 1 from public.team_portal_admin_audit where actor_id=v_admin and subject_id=v_subject and saved_access->>'team_id'=v_other::text) then
    raise exception 'Access changes must record the administrator and saved scope';
  end if;
  if public.approvals_org_id_for_user(v_admin) is not null then raise exception 'Admin alone granted image approval access'; end if;
  update public.team_portal_users set image_rights_approvals=true where user_id=v_admin;
  if public.approvals_org_id_for_user(v_admin) is distinct from v_org then raise exception 'Admin image access lost its assigned-team scope'; end if;

  perform set_config('request.jwt.claim.sub',v_admin::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_admin,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  if not public.team_portal_has_access('admin') or not public.team_portal_has_access('compensation_overview') then raise exception 'Administrator rights were not recognized'; end if;
  select count(*) into v_count from public.team_portal_users;
  if v_count<>1 then raise exception 'Admin broadened profile RLS beyond the current account'; end if;
  select count(*) into v_count from public.teams where id=v_other;
  if v_count<>0 then raise exception 'Compensation previews broadened direct team-table RLS'; end if;
  v_denied:=false;
  begin
    update public.team_portal_users set admin=true where user_id=v_normal;
  exception when insufficient_privilege then v_denied:=true;
  end;
  if not v_denied then raise exception 'Browser can change administrator status directly'; end if;
  v_denied:=false;
  begin
    perform public.team_portal_admin_save_user(v_admin,v_subject,v_team,false,false);
  exception when insufficient_privilege then v_denied:=true;
  end;
  if not v_denied then raise exception 'Browser bypassed the verified server actor'; end if;
  execute 'reset role';

  update public.team_portal_users set admin=false where user_id=v_admin;
  v_denied:=false;
  begin
    perform public.team_portal_admin_save_user(v_admin,v_subject,v_team,false,false);
  exception when insufficient_privilege then v_denied:=true;
  end;
  if not v_denied then raise exception 'A revoked administrator still saved user access'; end if;
  if not exists(select 1 from public.team_portal_users where user_id=v_subject and team_id=v_other and compensation_overview and not image_rights_approvals and not admin) then
    raise exception 'A rejected request changed the user';
  end if;
end;
$$;
