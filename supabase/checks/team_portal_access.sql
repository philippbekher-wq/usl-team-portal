-- Run after the migration in the same BEGIN/ROLLBACK transaction. No emails,
-- real submissions, or physical Storage objects are created by these checks.
do $$
declare
  v_user uuid:=gen_random_uuid(); v_other uuid:=gen_random_uuid();
  v_org uuid:=gen_random_uuid(); v_sub uuid:=gen_random_uuid(); v_team uuid:=gen_random_uuid();
  v_player uuid:=gen_random_uuid(); v_sponsor uuid:=gen_random_uuid();
  v_rec text:='rec'||substr(replace(gen_random_uuid()::text,'-',''),1,14);
  v_code text:='Q'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,4));
  v_path text; v_mask integer; v_comp boolean; v_images boolean;
  v_count integer; v_denied boolean;
begin
  if not (select relrowsecurity from pg_class where oid='public.team_portal_users'::regclass) then
    raise exception 'Portal access must enforce RLS';
  end if;
  if has_table_privilege('authenticated','public.team_portal_users','INSERT,UPDATE,DELETE')
    or has_table_privilege('anon','public.team_portal_users','SELECT,INSERT,UPDATE,DELETE') then
    raise exception 'Clients must not grant themselves access';
  end if;
  if has_function_privilege('authenticated','public.sync_team_portal_access_account()','EXECUTE') then
    raise exception 'Auth provisioning must not be callable from the browser';
  end if;
  insert into auth.users(id,email,aud,role) values
    (v_user,'portal-access-'||v_user||'@example.test','authenticated','authenticated'),
    (v_other,'portal-access-'||v_other||'@example.test','authenticated','authenticated');
  if not exists(select 1 from public.team_portal_users where user_id=v_user and not compensation_overview and not image_rights_approvals) then
    raise exception 'New accounts must be provisioned with both switches unchecked';
  end if;
  insert into public.teams(id,airtable_rec_id,name) values(v_team,v_rec,'QA Portal Access');
  update public.team_portal_users set team_id=v_team where user_id=v_user;
  insert into public.approvals_organizations(id,name,org_code,team_airtable_rec_id)
    values(v_org,'QA Portal Access',v_code,v_rec);
  insert into public.approvals_players(id,airtable_rec_id,full_name,team_airtable_rec_ids)
    values(v_player,'rec'||substr(replace(gen_random_uuid()::text,'-',''),1,14),'QA Access Player',array[v_rec]);
  insert into public.approvals_sponsors(id,organization_id,name,status)
    values(v_sponsor,v_org,'QA Access Sponsor','verified');
  insert into public.approvals_submissions(id,submission_code,organization_id,season_year,
    submitted_by_email,media_type,product_kind,platform_control,usage_channels,first_use_date,
    is_template,already_used,material_type_code,track,reply_by,idempotency_key)
    values(v_sub,'QA-ACCESS-'||v_sub,v_org,extract(year from now())::integer,
      'qa@example.test','graphic','neither',array['club']::public.approvals_platform_control[],
      array['social_media']::public.approvals_usage_channel[],current_date,false,false,'other',
      'pre_approval',now()+interval '5 days',gen_random_uuid());
  v_path:=v_code||'/2026/_staging/'||gen_random_uuid()||'/fixture.png';
  insert into storage.objects(bucket_id,name,owner_id) values('approvals',v_path,v_user::text);

  for v_mask in 0..3 loop
    v_comp:=(v_mask & 1)=1; v_images:=(v_mask & 2)=2;
    update public.team_portal_users set compensation_overview=v_comp,image_rights_approvals=v_images where user_id=v_user;
    if (public.approvals_org_id_for_user(v_user) is not null) is distinct from v_images then
      raise exception 'Club submission RPC resolver bypassed access switches for mask %',v_mask;
    end if;
    perform set_config('request.jwt.claim.sub',v_user::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',v_user,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    select count(*) into v_count from public.team_portal_users;
    if v_count<>1 then raise exception 'Account can read another account permission row'; end if;
    if public.team_portal_has_access('compensation_overview') is distinct from v_comp
      or public.team_portal_has_access('image_rights_approvals') is distinct from v_images then
      raise exception 'Access helper returned incorrect switches';
    end if;
    select count(*) into v_count from public.approvals_organizations where id=v_org;
    if v_count<>v_images::integer then raise exception 'Organization RLS bypassed image access'; end if;
    select count(*) into v_count from public.approvals_players where id=v_player;
    if v_count<>v_images::integer then raise exception 'Roster RLS bypassed image access'; end if;
    select count(*) into v_count from public.approvals_sponsors where id=v_sponsor;
    if v_count<>v_images::integer then raise exception 'Sponsor RLS bypassed image access'; end if;
    select count(*) into v_count from public.approvals_submissions where id=v_sub;
    if v_count<>v_images::integer then raise exception 'Submission RLS bypassed image access'; end if;
    select count(*) into v_count from public.approvals_material_types;
    if (v_count>0) is distinct from v_images then raise exception 'Lookup RLS bypassed image access'; end if;
    select count(*) into v_count from public.approvals_affiliates;
    if not v_images and v_count<>0 then raise exception 'Verified affiliates bypassed image access'; end if;
    select count(*) into v_count from storage.objects where bucket_id='approvals' and name=v_path;
    if v_count<>v_images::integer then raise exception 'Storage read bypassed image access'; end if;
    v_denied:=false;
    begin
      insert into storage.objects(bucket_id,name,owner_id)
        values('approvals',v_code||'/2026/_staging/'||gen_random_uuid()||'/new.png',v_user::text);
    exception when insufficient_privilege then v_denied:=true;
    end;
    if v_denied=v_images then raise exception 'Storage upload permission did not follow the image switch'; end if;
    v_denied:=false;
    begin
      update public.team_portal_users set compensation_overview=true,image_rights_approvals=true where user_id=v_user;
    exception when insufficient_privilege then v_denied:=true;
    end;
    if not v_denied then raise exception 'Account could change its own feature switches'; end if;
    execute 'reset role';
  end loop;

  update auth.users set email='portal-access-updated-'||v_user||'@example.test' where id=v_user;
  if not exists(select 1 from public.team_portal_users where user_id=v_user
    and email='portal-access-updated-'||v_user||'@example.test' and compensation_overview and image_rights_approvals) then
    raise exception 'Auth email synchronization changed permissions';
  end if;
end;
$$;
