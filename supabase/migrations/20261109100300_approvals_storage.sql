-- USLPA Image Rights Approvals: private bucket for uploaded materials.
-- Rollback: supabase/rollbacks/approvals/20261109100300_approvals_storage.down.sql.
--
-- Paths: {org_code}/{year}/_staging/{uuid}/{file}       while the form is open
--        {org_code}/{year}/{submission_id}/{file}       once submitted
--        {org_code}/{year}/year-end/{batch_id}/{file}   year-end index sheets
--
-- There is deliberately no MIME allowlist: PSD, AI and similar files must still
-- be accepted and flagged, so a deadline is never lost over a file type.
-- file_size_limit matches MAX_FILE_BYTES in supabase/functions/_shared/approvals/rules.ts;
-- change both together.

insert into storage.buckets (id, name, public, file_size_limit)
values ('approvals', 'approvals', false, 52428800)
on conflict (id) do nothing;

create policy "Approvals: read own organization's files"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'approvals'
    and (storage.foldername(name))[1] = (select public.approvals_current_org_code())
  );

create policy "Approvals: upload to own staging folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'approvals'
    and (storage.foldername(name))[1] = (select public.approvals_current_org_code())
    and (storage.foldername(name))[3] = '_staging'
  );

-- Lets the form really remove a file the user took back out before submitting.
create policy "Approvals: delete own staged uploads"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'approvals'
    and (storage.foldername(name))[1] = (select public.approvals_current_org_code())
    and (storage.foldername(name))[3] = '_staging'
    and owner_id = (select auth.uid())::text
  );
