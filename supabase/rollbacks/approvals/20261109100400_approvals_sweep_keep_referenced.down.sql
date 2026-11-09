-- Reverts 20261109100400_approvals_sweep_keep_referenced.sql by restoring the
-- original definition. Not needed when rolling back the whole feature, because
-- 20261109100100_approvals_functions.down.sql drops the function; it exists so
-- this migration can be reverted on its own.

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
     and o.created_at < now() - p_older_than;
$$;
