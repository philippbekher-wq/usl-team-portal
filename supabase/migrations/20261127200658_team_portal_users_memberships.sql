-- One account has one optional team; a team can have any number of accounts.
-- Retain existing user IDs, email labels and individual feature switches.
alter table public.team_portal_access rename to team_portal_users;
alter table public.team_portal_users
  add column team_id uuid references public.teams(id) on delete set null;
create index team_portal_users_team_id_idx on public.team_portal_users(team_id);
alter trigger team_portal_access_updated_at on public.team_portal_users
  rename to team_portal_users_updated_at;
comment on table public.team_portal_users is 'Team Portal accounts: assign team_id and enable individual features here. Multiple users may share a team.';
comment on column public.team_portal_users.team_id is 'Assigned club, referencing teams.id. Leave empty until assigned. This column is deliberately not unique.';

do $$ begin
  if exists(select 1 from public.teams where auth_user_id is not null group by auth_user_id having count(*)>1) then
    raise exception 'Resolve duplicate team assignments before migrating portal users';
  end if;
end $$;
-- A manually removed access row is recreated disabled, preserving fail-closed access.
insert into public.team_portal_users(user_id,email)
  select u.id,u.email from auth.users u
  where exists(select 1 from public.teams t where t.auth_user_id=u.id)
  on conflict(user_id) do nothing;
update public.team_portal_users p set team_id=t.id
  from public.teams t where t.auth_user_id=p.user_id;

create or replace function public.sync_team_portal_access_account()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.team_portal_users(user_id,email) values(new.id,new.email)
  on conflict(user_id) do update set email=excluded.email;
  return new;
end;
$$;

create or replace function public.team_portal_has_access(p_feature text)
returns boolean language sql stable security invoker set search_path='' as $$
  select coalesce((select case p_feature
    when 'compensation_overview' then p.compensation_overview
    when 'image_rights_approvals' then p.image_rights_approvals
    else false end
    from public.team_portal_users p where p.user_id=(select auth.uid())),false);
$$;

create or replace function public.approvals_org_id_for_user(p_user_id uuid)
returns uuid language sql stable security definer set search_path='' as $$
  select o.id from public.team_portal_users p
  join public.teams t on t.id=p.team_id
  join public.approvals_organizations o on o.team_airtable_rec_id=t.airtable_rec_id
  where p.user_id=p_user_id and p.image_rights_approvals;
$$;

drop policy "Users read their own team" on public.teams;
create policy "Portal users read their assigned team" on public.teams
  for select to authenticated
  using(id in(select p.team_id from public.team_portal_users p where p.user_id=(select auth.uid())));
-- Per-account RLS and grants follow the renamed table unchanged.

-- Cached portal bundles and older Edge isolates can still read their own flags
-- during rollout. This is a read-only compatibility API, not another user table.
create view public.team_portal_access with(security_invoker=true) as
  select user_id,email,compensation_overview,image_rights_approvals,updated_at
  from public.team_portal_users;
revoke all on public.team_portal_access from public,anon,authenticated,service_role;
grant select on public.team_portal_access to authenticated,service_role;
comment on view public.team_portal_access is 'Read-only compatibility view for cached Team Portal clients. Manage accounts in team_portal_users.';

drop trigger teams_detach_previous_link on public.teams;
drop function public.detach_previous_team_links();
alter table public.teams drop column auth_user_id;
