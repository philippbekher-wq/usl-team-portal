alter table public.team_portal_users add column admin boolean not null default false;
comment on column public.team_portal_users.admin is 'Allow compensation-only previews for any club and Team Portal user management. Set administrator status in Supabase; the portal cannot promote users. Image approvals retain the assigned-team boundary.';

create or replace function public.team_portal_has_access(p_feature text)
returns boolean language sql stable security invoker set search_path='' as $$
  select coalesce((select case p_feature
    when 'admin' then p.admin
    when 'compensation_overview' then p.compensation_overview or p.admin
    when 'image_rights_approvals' then p.image_rights_approvals
    else false end
    from public.team_portal_users p where p.user_id=(select auth.uid())),false);
$$;

create table public.team_portal_admin_audit (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  subject_id uuid not null,
  previous_access jsonb not null,
  saved_access jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.team_portal_admin_audit enable row level security;
revoke all on public.team_portal_admin_audit from public,anon,authenticated;
grant all on public.team_portal_admin_audit to service_role;
grant usage,select on sequence public.team_portal_admin_audit_id_seq to service_role;
create index team_portal_admin_audit_actor_id_idx on public.team_portal_admin_audit(actor_id);

-- Only the server can call this. It passes the actor verified from Auth and
-- rechecks current administrator status inside the transaction. Admin promotion
-- is intentionally absent from the parameter list and UPDATE statement.
create function public.team_portal_admin_save_user(
  p_actor uuid,p_user uuid,p_team uuid,p_compensation boolean,p_approvals boolean
)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_before public.team_portal_users; v_after public.team_portal_users;
begin
  -- Deterministic lock order also handles administrators editing each other.
  perform 1 from public.team_portal_users where user_id in(p_actor,p_user) order by user_id for update;
  if not exists(select 1 from public.team_portal_users where user_id=p_actor and admin) then
    raise exception 'access_denied' using errcode='42501';
  end if;
  if p_compensation is null or p_approvals is null then
    raise exception 'invalid_access' using errcode='22023';
  end if;
  if p_team is not null and not exists(select 1 from public.teams where id=p_team) then
    raise exception 'invalid_team' using errcode='22023';
  end if;
  select * into v_before from public.team_portal_users where user_id=p_user;
  if not found then raise exception 'user_not_found' using errcode='P0002'; end if;
  update public.team_portal_users set team_id=p_team,
    compensation_overview=p_compensation,image_rights_approvals=p_approvals
    where user_id=p_user returning * into v_after;
  insert into public.team_portal_admin_audit(actor_id,subject_id,previous_access,saved_access)
    values(p_actor,p_user,
      jsonb_build_object('team_id',v_before.team_id,'compensation_overview',v_before.compensation_overview,'image_rights_approvals',v_before.image_rights_approvals),
      jsonb_build_object('team_id',v_after.team_id,'compensation_overview',v_after.compensation_overview,'image_rights_approvals',v_after.image_rights_approvals));
  return to_jsonb(v_after);
end;
$$;
revoke all on function public.team_portal_admin_save_user(uuid,uuid,uuid,boolean,boolean) from public,anon,authenticated;
grant execute on function public.team_portal_admin_save_user(uuid,uuid,uuid,boolean,boolean) to service_role;
-- Existing profile/teams RLS stays self/assigned-team-only, including for admins.
-- Cross-team compensation is authorized explicitly in the compensation APIs.
