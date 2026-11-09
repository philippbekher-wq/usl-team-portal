-- USLPA Image Rights Approvals: access control.
-- Rollback: supabase/rollbacks/approvals/20261109100200_approvals_rls.down.sql.
--
-- Signed-in users get SELECT on their own organization's rows and nothing else.
-- All writes go through the service-role-only functions, because a direct insert
-- could forge the submission ID, track, reply-by date or status, and decision
-- fields must stay reserved for future USLPA staff roles.

alter table public.approvals_leagues enable row level security;
alter table public.approvals_organizations enable row level security;
alter table public.approvals_organization_members enable row level security;
alter table public.approvals_material_types enable row level security;
alter table public.approvals_players enable row level security;
alter table public.approvals_sync_state enable row level security;
alter table public.approvals_sponsors enable row level security;
alter table public.approvals_affiliates enable row level security;
alter table public.approvals_submissions enable row level security;
alter table public.approvals_submission_sponsors enable row level security;
alter table public.approvals_submission_players enable row level security;
alter table public.approvals_submission_affiliates enable row level security;
alter table public.approvals_submission_files enable row level security;
alter table public.approvals_year_end_batches enable row level security;
alter table public.approvals_id_counters enable row level security;

-- ---------------------------------------------------------------------------
-- Grants: explicit, because new tables aren't exposed to the Data API by default.
-- ---------------------------------------------------------------------------
revoke all on
  public.approvals_leagues,
  public.approvals_organizations,
  public.approvals_organization_members,
  public.approvals_material_types,
  public.approvals_players,
  public.approvals_sync_state,
  public.approvals_sponsors,
  public.approvals_affiliates,
  public.approvals_submissions,
  public.approvals_submission_sponsors,
  public.approvals_submission_players,
  public.approvals_submission_affiliates,
  public.approvals_submission_files,
  public.approvals_year_end_batches,
  public.approvals_id_counters
from public, anon, authenticated;

grant select on
  public.approvals_leagues,
  public.approvals_organizations,
  public.approvals_organization_members,
  public.approvals_material_types,
  public.approvals_players,
  public.approvals_sponsors,
  public.approvals_affiliates,
  public.approvals_submissions,
  public.approvals_submission_sponsors,
  public.approvals_submission_players,
  public.approvals_submission_affiliates,
  public.approvals_submission_files,
  public.approvals_year_end_batches
to authenticated;

grant all on
  public.approvals_leagues,
  public.approvals_organizations,
  public.approvals_organization_members,
  public.approvals_material_types,
  public.approvals_players,
  public.approvals_sync_state,
  public.approvals_sponsors,
  public.approvals_affiliates,
  public.approvals_submissions,
  public.approvals_submission_sponsors,
  public.approvals_submission_players,
  public.approvals_submission_affiliates,
  public.approvals_submission_files,
  public.approvals_year_end_batches,
  public.approvals_id_counters
to service_role;

-- ---------------------------------------------------------------------------
-- Read policies. approvals_sync_state and approvals_id_counters have none.
-- ---------------------------------------------------------------------------
create policy "Signed-in users read leagues"
  on public.approvals_leagues for select to authenticated
  using (true);

create policy "Signed-in users read material types"
  on public.approvals_material_types for select to authenticated
  using (true);

create policy "Users read their own organization"
  on public.approvals_organizations for select to authenticated
  using (id = (select public.approvals_current_org_id()));

create policy "Users read their own membership"
  on public.approvals_organization_members for select to authenticated
  using (user_id = (select auth.uid()));

-- Clubs see their roster; the league can search everyone.
create policy "Users read their roster"
  on public.approvals_players for select to authenticated
  using (
    exists (
      select 1
        from public.approvals_organizations o
       where o.id = (select public.approvals_current_org_id())
         and (o.org_type = 'league' or o.team_airtable_rec_id = any (team_airtable_rec_ids))
    )
  );

create policy "Users read their organization's sponsors"
  on public.approvals_sponsors for select to authenticated
  using (organization_id = (select public.approvals_current_org_id()));

-- Unverified names typed by another organization stay private to it.
create policy "Users read verified or own affiliates"
  on public.approvals_affiliates for select to authenticated
  using (status = 'verified' or created_by_org_id = (select public.approvals_current_org_id()));

create policy "Users read their organization's submissions"
  on public.approvals_submissions for select to authenticated
  using (organization_id = (select public.approvals_current_org_id()));

create policy "Users read their organization's submission sponsors"
  on public.approvals_submission_sponsors for select to authenticated
  using (
    exists (
      select 1 from public.approvals_submissions s
       where s.id = submission_id
         and s.organization_id = (select public.approvals_current_org_id())
    )
  );

create policy "Users read their organization's submission players"
  on public.approvals_submission_players for select to authenticated
  using (
    exists (
      select 1 from public.approvals_submissions s
       where s.id = submission_id
         and s.organization_id = (select public.approvals_current_org_id())
    )
  );

create policy "Users read their organization's submission affiliates"
  on public.approvals_submission_affiliates for select to authenticated
  using (
    exists (
      select 1 from public.approvals_submissions s
       where s.id = submission_id
         and s.organization_id = (select public.approvals_current_org_id())
    )
  );

create policy "Users read their organization's submission files"
  on public.approvals_submission_files for select to authenticated
  using (
    exists (
      select 1 from public.approvals_submissions s
       where s.id = submission_id
         and s.organization_id = (select public.approvals_current_org_id())
    )
  );

create policy "Users read their organization's year-end batches"
  on public.approvals_year_end_batches for select to authenticated
  using (organization_id = (select public.approvals_current_org_id()));
