-- Reverts 20261109100100_approvals_functions.sql. Run after the RLS rollback.

drop function if exists public.approvals_stale_staged_paths(text, interval);
drop function if exists public.approvals_acquire_player_sync(interval);
drop function if exists public.approvals_create_year_end_batch(uuid, text, jsonb);
drop function if exists public.approvals_create_submission(uuid, text, jsonb);
drop function if exists public.approvals_submission_summary(uuid);
drop function if exists public.approvals_current_org_code();
drop function if exists public.approvals_current_org_id();
drop function if exists public.approvals_org_id_for_user(uuid);
