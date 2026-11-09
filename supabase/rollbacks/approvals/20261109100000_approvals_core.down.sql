-- Reverts 20261109100000_approvals_core.sql. Run last.
-- DESTROYS all approvals data: export anything worth keeping first.
-- Only approvals_* objects are touched; public.teams and auth.users are not.

drop table if exists public.approvals_id_counters;
drop table if exists public.approvals_year_end_batches;
drop table if exists public.approvals_submission_files;
drop table if exists public.approvals_submission_affiliates;
drop table if exists public.approvals_submission_players;
drop table if exists public.approvals_submission_sponsors;
drop table if exists public.approvals_submissions;
drop table if exists public.approvals_affiliates;
drop table if exists public.approvals_sponsors;
drop table if exists public.approvals_sync_state;
drop table if exists public.approvals_players;
drop table if exists public.approvals_material_types;
drop table if exists public.approvals_organization_members;
drop table if exists public.approvals_organizations;
drop table if exists public.approvals_leagues;

drop type if exists public.approvals_counter_kind;
drop type if exists public.approvals_flag;
drop type if exists public.approvals_decision;
drop type if exists public.approvals_status;
drop type if exists public.approvals_track;
drop type if exists public.approvals_usage_channel;
drop type if exists public.approvals_platform_control;
drop type if exists public.approvals_product_kind;
drop type if exists public.approvals_media_type;
drop type if exists public.approvals_verification_status;
drop type if exists public.approvals_member_role;
drop type if exists public.approvals_org_track;
drop type if exists public.approvals_org_type;
