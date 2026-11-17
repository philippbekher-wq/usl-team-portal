-- Reverts 20261109100300_approvals_storage.sql. Run this one first.
--
-- The bucket itself can't be removed from SQL, because a trigger blocks direct
-- deletes from Storage tables. Empty and delete it through the Storage API:
--   node --env-file=.env.local scripts/approvals/remove-bucket.mjs --confirm

drop policy if exists "Approvals: read own organization's files" on storage.objects;
drop policy if exists "Approvals: upload to own staging folder" on storage.objects;
drop policy if exists "Approvals: delete own staged uploads" on storage.objects;
