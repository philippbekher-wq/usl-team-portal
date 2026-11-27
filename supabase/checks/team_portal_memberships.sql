-- Rollback-only: shared-team users, independent rights, reassignment and removal.
do $$
declare
  v_a uuid:=gen_random_uuid(); v_b uuid:=gen_random_uuid();
  v_team uuid:=gen_random_uuid(); v_other_team uuid:=gen_random_uuid();
  v_org uuid:=gen_random_uuid(); v_other_org uuid:=gen_random_uuid();
  v_rec text:='rec'||substr(replace(gen_random_uuid()::text,'-',''),1,14);
  v_other_rec text:='rec'||substr(replace(gen_random_uuid()::text,'-',''),1,14);
  v_count integer; v_denied boolean;
begin
  if exists(select 1 from information_schema.columns where table_schema='public' and table_name='teams' and column_name='auth_user_id') then
    raise exception 'The old teams.auth_user_id field remains';
  end if;
  if not exists(select 1 from pg_class where oid='public.team_portal_access'::regclass and relkind='v' and reloptions @> array['security_invoker=true']) then
    raise exception 'Cached clients need an RLS-preserving compatibility view';
  end if;
  insert into auth.users(id,email,aud,role) values
    (v_a,'membership-a-'||v_a||'@example.test','authenticated','authenticated'),
    (v_b,'membership-b-'||v_b||'@example.test','authenticated','authenticated');
  if not exists(select 1 from public.team_portal_users where user_id=v_a and team_id is null and not compensation_overview and not image_rights_approvals) then
    raise exception 'New users must start unassigned and disabled';
  end if;
  insert into public.teams(id,name,airtable_rec_id) values
    (v_team,'QA Shared Club',v_rec),(v_other_team,'QA Other Club',v_other_rec);
  insert into public.approvals_organizations(id,name,org_code,team_airtable_rec_id) values
    (v_org,'QA Shared Club','Q'||upper(substr(replace(v_org::text,'-',''),1,4)),v_rec),
    (v_other_org,'QA Other Club','Q'||upper(substr(replace(v_other_org::text,'-',''),1,4)),v_other_rec);
  update public.team_portal_users set team_id=v_team,compensation_overview=true,image_rights_approvals=true where user_id=v_a;
  update public.team_portal_users set team_id=v_team,compensation_overview=true,image_rights_approvals=false where user_id=v_b;
  select count(*) into v_count from public.team_portal_users where team_id=v_team;
  if v_count<>2 then raise exception 'Adding a team member detached an existing member'; end if;
  if public.approvals_org_id_for_user(v_a) is distinct from v_org or public.approvals_org_id_for_user(v_b) is not null then
    raise exception 'Team members must retain independent approval permissions';
  end if;

  perform set_config('request.jwt.claim.sub',v_a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_a,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  select count(*) into v_count from public.team_portal_users;
  if v_count<>1 then raise exception 'Members can read another account profile'; end if;
  select count(*) into v_count from public.team_portal_access;
  if v_count<>1 then raise exception 'Compatibility view bypasses account RLS'; end if;
  select count(*) into v_count from public.teams where id=v_team;
  if v_count<>1 then raise exception 'Assigned team is not visible'; end if;
  select count(*) into v_count from public.teams where id=v_other_team;
  if v_count<>0 then raise exception 'Another club is visible'; end if;
  v_denied:=false;
  begin
    update public.team_portal_users set team_id=v_other_team where user_id=v_a;
  exception when insufficient_privilege then v_denied:=true;
  end;
  if not v_denied then raise exception 'A user can change their own team'; end if;
  v_denied:=false;
  begin
    update public.team_portal_access set image_rights_approvals=true where user_id=v_a;
  exception when insufficient_privilege then v_denied:=true;
  end;
  if not v_denied then raise exception 'Legacy view can be used to change permissions'; end if;
  execute 'reset role';

  update public.team_portal_users set image_rights_approvals=true where user_id=v_b;
  if public.approvals_org_id_for_user(v_b) is distinct from v_org then raise exception 'Second user cannot resolve the shared club'; end if;
  update public.team_portal_users set team_id=v_other_team where user_id=v_a;
  if public.approvals_org_id_for_user(v_a) is distinct from v_other_org or public.approvals_org_id_for_user(v_b) is distinct from v_org then
    raise exception 'Reassigning one member changed the other member or resolved an old club';
  end if;
  execute 'set local role authenticated';
  select count(*) into v_count from public.teams where id=v_other_team;
  if v_count<>1 then raise exception 'Reassignment did not expose the new team'; end if;
  select count(*) into v_count from public.teams where id=v_team;
  if v_count<>0 then raise exception 'Old team remains visible after reassignment'; end if;
  execute 'reset role';

  update public.team_portal_users set team_id=null where user_id=v_a;
  if public.approvals_org_id_for_user(v_a) is not null then raise exception 'Unassigned member retains approvals ownership'; end if;
  delete from auth.users where id=v_a;
  if public.approvals_org_id_for_user(v_b) is distinct from v_org then raise exception 'Deleting one account removed another team member'; end if;
  update auth.users set email='membership-updated-'||v_b||'@example.test' where id=v_b;
  if not exists(select 1 from public.team_portal_users where user_id=v_b and team_id=v_team and compensation_overview and image_rights_approvals and email='membership-updated-'||v_b||'@example.test') then
    raise exception 'Updating email changed team assignment or feature permissions';
  end if;
end;
$$;
