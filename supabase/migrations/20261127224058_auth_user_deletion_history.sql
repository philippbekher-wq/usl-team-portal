-- Account deletion must retain review history. The identifying user reference
-- becomes NULL, matching the existing comments, decisions and intake records.
do $$
declare item record;
begin
  for item in select * from (values
    ('approvals_review_drafts','updated_by'),
    ('approvals_review_proofs','uploaded_by'),
    ('approvals_review_cures','verified_by'),
    ('approvals_review_violations','confirmed_by'),
    ('approvals_review_violations','voided_by'),
    ('approvals_review_damages','assessed_by'),
    ('approvals_review_seasons','updated_by'),
    ('approvals_review_audit','actor_id'),
    ('approvals_review_batches','reviewed_by')
  ) as refs(table_name,column_name) loop
    execute format('alter table public.%I drop constraint %I',item.table_name,item.table_name||'_'||item.column_name||'_fkey');
    execute format('alter table public.%I add constraint %I foreign key (%I) references auth.users(id) on delete set null',
      item.table_name,item.table_name||'_'||item.column_name||'_fkey',item.column_name);
  end loop;
end;
$$;
