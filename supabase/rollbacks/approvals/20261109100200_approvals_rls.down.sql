-- Reverts 20261109100200_approvals_rls.sql. Run after the storage rollback.

drop policy if exists "Signed-in users read leagues" on public.approvals_leagues;
drop policy if exists "Signed-in users read material types" on public.approvals_material_types;
drop policy if exists "Users read their own organization" on public.approvals_organizations;
drop policy if exists "Users read their own membership" on public.approvals_organization_members;
drop policy if exists "Users read their roster" on public.approvals_players;
drop policy if exists "Users read their organization's sponsors" on public.approvals_sponsors;
drop policy if exists "Users read verified or own affiliates" on public.approvals_affiliates;
drop policy if exists "Users read their organization's submissions" on public.approvals_submissions;
drop policy if exists "Users read their organization's submission sponsors" on public.approvals_submission_sponsors;
drop policy if exists "Users read their organization's submission players" on public.approvals_submission_players;
drop policy if exists "Users read their organization's submission affiliates" on public.approvals_submission_affiliates;
drop policy if exists "Users read their organization's submission files" on public.approvals_submission_files;
drop policy if exists "Users read their organization's year-end batches" on public.approvals_year_end_batches;
