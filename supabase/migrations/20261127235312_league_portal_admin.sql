-- Membership management only. Shared Auth, team access and submission ownership
-- are unchanged. The verified actor is supplied by team-portal-admin.
create function public.team_portal_admin_save_league_rep(
  p_actor uuid, p_user uuid, p_organization uuid, p_display_name text,
  p_active boolean, p_previous_organization uuid default null
)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  v_before jsonb; v_after jsonb; v_target public.approvals_league_reps;
  v_operation text;
begin
  -- The profile exists for every Auth account. Locking it serializes league
  -- grants even when this is the user's first membership. Match the existing
  -- team save lock order so administrators editing each other cannot deadlock.
  perform 1 from public.team_portal_users
    where user_id in(p_actor,p_user) order by user_id for update;
  if not exists(select 1 from public.team_portal_users where user_id=p_actor and admin) then
    raise exception 'not_admin' using errcode='42501';
  end if;
  if not exists(select 1 from public.team_portal_users where user_id=p_user) then
    raise exception 'user_not_found' using errcode='P0002';
  end if;
  if p_active is null or char_length(coalesce(p_display_name,''))>160
    or coalesce(p_display_name,'') ~ '[[:cntrl:]]'
    or (p_previous_organization is distinct from p_organization and p_previous_organization is not null and not p_active) then
    raise exception 'invalid_membership' using errcode='22023';
  end if;
  if not exists(select 1 from public.approvals_organizations where id=p_organization and organization_type='league') then
    raise exception 'invalid_league' using errcode='22023';
  end if;
  if p_previous_organization is not null and not exists(
    select 1 from public.approvals_league_reps where organization_id=p_previous_organization and user_id=p_user
  ) then
    raise exception 'membership_not_found' using errcode='P0002';
  end if;
  -- Reactivation never silently transfers a user away from another league.
  -- A deliberate league change must identify the membership being replaced.
  if p_active and exists(select 1 from public.approvals_league_reps
    where user_id=p_user and is_active and organization_id<>p_organization
      and (p_previous_organization is null or organization_id<>p_previous_organization)) then
    raise exception 'league_already_active' using errcode='P0001';
  end if;
  select coalesce(jsonb_agg(to_jsonb(r) order by r.organization_id),'[]'::jsonb) into v_before
    from public.approvals_league_reps r where r.user_id=p_user;
  if p_previous_organization is not null and p_previous_organization<>p_organization then
    update public.approvals_league_reps set is_active=false
      where organization_id=p_previous_organization and user_id=p_user;
  end if;
  insert into public.approvals_league_reps(organization_id,user_id,display_name,is_active)
    values(p_organization,p_user,nullif(btrim(p_display_name),''),p_active)
    on conflict(organization_id,user_id) do update
      set display_name=excluded.display_name,is_active=excluded.is_active
    returning * into v_target;
  select coalesce(jsonb_agg(to_jsonb(r) order by r.organization_id),'[]'::jsonb) into v_after
    from public.approvals_league_reps r where r.user_id=p_user;
  v_operation := case when p_previous_organization is null then 'grant'
    when p_previous_organization<>p_organization then 'change_league'
    when not p_active then 'deactivate' else 'save' end;
  if v_before is distinct from v_after then
    insert into public.team_portal_admin_audit(actor_id,subject_id,previous_access,saved_access)
      values(p_actor,p_user,jsonb_build_object('kind','league_membership','memberships',v_before),
        jsonb_build_object('kind','league_membership','operation',v_operation,'memberships',v_after));
  end if;
  return to_jsonb(v_target);
end;
$$;
revoke all on function public.team_portal_admin_save_league_rep(uuid,uuid,uuid,text,boolean,uuid) from public,anon,authenticated;
grant execute on function public.team_portal_admin_save_league_rep(uuid,uuid,uuid,text,boolean,uuid) to service_role;

comment on function public.team_portal_admin_save_league_rep(uuid,uuid,uuid,text,boolean,uuid)
  is 'Server-only league membership transaction with current admin check and private audit. Does not modify team permissions, Auth accounts or submissions.';
