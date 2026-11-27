-- Per-account feature switches. Only administrators/service code may change them.
create table public.team_portal_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  compensation_overview boolean not null default false,
  image_rights_approvals boolean not null default false,
  updated_at timestamptz not null default now()
);
comment on table public.team_portal_access is 'Team Portal access per Auth account. Check either feature, both, or neither in the Supabase Table Editor. Team assignment remains in public.teams.';
comment on column public.team_portal_access.email is 'Account label synchronized from Auth; permissions are keyed by user_id, never by this email.';
comment on column public.team_portal_access.compensation_overview is 'Allow the compensation tab, compensation figures, league histograms and league-player data.';
comment on column public.team_portal_access.image_rights_approvals is 'Allow the image approvals tab, submission forms, approvals data and uploads.';
alter table public.team_portal_access enable row level security;
revoke all on public.team_portal_access from public,anon,authenticated;
grant select on public.team_portal_access to authenticated;
grant all on public.team_portal_access to service_role;
create policy "Accounts read their own portal access"
  on public.team_portal_access for select to authenticated
  using (user_id=(select auth.uid()));
create trigger team_portal_access_updated_at before update on public.team_portal_access
  for each row execute function extensions.moddatetime('updated_at');

-- Preserve existing club logins. Other shared-project accounts start unchecked.
insert into public.team_portal_access(user_id,email,compensation_overview,image_rights_approvals)
select u.id,u.email,
  exists(select 1 from public.teams t where t.auth_user_id=u.id),
  exists(select 1 from public.teams t join public.approvals_organizations o on o.team_airtable_rec_id=t.airtable_rec_id where t.auth_user_id=u.id)
from auth.users u;

-- Provision unchecked switches for new accounts; email updates cannot grant access.
create function public.sync_team_portal_access_account()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.team_portal_access(user_id,email) values(new.id,new.email)
  on conflict(user_id) do update set email=excluded.email;
  return new;
end;
$$;
revoke all on function public.sync_team_portal_access_account() from public,anon,authenticated,service_role;
create trigger team_portal_access_account_created after insert on auth.users
  for each row execute function public.sync_team_portal_access_account();
create trigger team_portal_access_account_email_changed after update of email on auth.users
  for each row execute function public.sync_team_portal_access_account();

create function public.team_portal_has_access(p_feature text)
returns boolean language sql stable security invoker set search_path='' as $$
  select coalesce((select case p_feature
    when 'compensation_overview' then a.compensation_overview
    when 'image_rights_approvals' then a.image_rights_approvals
    else false end
    from public.team_portal_access a where a.user_id=(select auth.uid())),false);
$$;
revoke all on function public.team_portal_has_access(text) from public,anon,authenticated;
grant execute on function public.team_portal_has_access(text) to authenticated,service_role;

-- This is the club-only resolver; league submissions use a separate resolver.
-- Gate service-role submission RPCs as well as all existing ownership policies.
create or replace function public.approvals_org_id_for_user(p_user_id uuid)
returns uuid language sql stable security definer set search_path='' as $$
  select o.id from public.teams t
  join public.team_portal_access a on a.user_id=t.auth_user_id and a.image_rights_approvals
  join public.approvals_organizations o on o.team_airtable_rec_id=t.airtable_rec_id
  where t.auth_user_id=p_user_id order by t.updated_at desc limit 1;
$$;

-- Restrictive policies also cover shared lookup rows and verified affiliates,
-- whose original policies did not require club ownership. Service-role review
-- and league backends retain their independent authorization.
do $$ declare t text; begin
  foreach t in array array['approvals_leagues','approvals_organizations','approvals_material_types',
    'approvals_players','approvals_sponsors','approvals_affiliates','approvals_submissions',
    'approvals_submission_sponsors','approvals_submission_players','approvals_submission_affiliates',
    'approvals_submission_files','approvals_year_end_batches'] loop
    execute format('create policy "Team Portal image approvals permission" on public.%I as restrictive for select to authenticated using ((select public.team_portal_has_access(''image_rights_approvals'')))',t);
  end loop;
end $$;
-- Storage policies already resolve approvals_current_org_code(), which now
-- returns NULL when image approval access is unchecked. No other bucket changes.
