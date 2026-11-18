-- Track the USLPA notification independently from the submitter's receipt.
-- Existing submissions are not mailed retroactively by this migration.
alter table public.approvals_submissions
  add column staff_notification_sent_at timestamptz;
alter table public.approvals_year_end_batches
  add column staff_notification_sent_at timestamptz;
