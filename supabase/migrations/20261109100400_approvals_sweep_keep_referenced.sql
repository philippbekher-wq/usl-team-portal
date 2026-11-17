-- The sweep must never remove a staged file that a record still points to. That
-- happens when a post-commit move fails: the row deliberately keeps its staged
-- path so nothing is lost.
-- Rollback: supabase/rollbacks/approvals/20261109100400_approvals_sweep_keep_referenced.down.sql.

create or replace function public.approvals_stale_staged_paths(p_org_code text, p_older_than interval)
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select o.name
    from storage.objects o
   where o.bucket_id = 'approvals'
     and (storage.foldername(o.name))[1] = p_org_code
     and (storage.foldername(o.name))[3] = '_staging'
     and o.created_at < now() - p_older_than
     and not exists (
       select 1 from public.approvals_submission_files f where f.storage_path = o.name
     )
     and not exists (
       select 1 from public.approvals_year_end_batches b where b.index_file_path = o.name
     );
$$;
