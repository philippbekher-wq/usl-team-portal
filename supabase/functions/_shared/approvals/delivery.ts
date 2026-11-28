import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

import { type EmailMessage, sendEmail } from './email.ts'

type ReceiptTable = 'approvals_submissions' | 'approvals_year_end_batches'
type SentColumn = 'confirmation_email_sent_at' | 'staff_notification_sent_at'

/** Staff copies follow the review portal's active memberships and notification preferences. */
export async function staffRecipients(admin: SupabaseClient): Promise<string[]> {
  const { data: staff, error } = await admin
    .from('approvals_review_staff')
    .select('user_id')
    .eq('is_active', true)
    .eq('staff_notifications_muted', false)
  if (error) throw error
  const emails = await Promise.all((staff ?? []).map(async ({ user_id }) => {
    const { data, error: userError } = await admin.auth.admin.getUserById(user_id)
    if (userError) throw userError
    return data.user?.email?.trim().toLowerCase() ?? ''
  }))
  return [...new Set(emails.filter(Boolean))]
}

async function staffNoticeWasSent(admin: SupabaseClient, table: ReceiptTable, id: string) {
  const { data, error } = await admin.from(table).select('staff_notification_sent_at').eq('id', id).single()
  if (error) throw error
  return data.staff_notification_sent_at !== null
}

/** Receipts and staff notifications have independent delivery claims. */
export async function sendOnce(
  admin: SupabaseClient,
  table: ReceiptTable,
  id: string,
  to: string | string[],
  message: EmailMessage,
  column: SentColumn = 'confirmation_email_sent_at',
) {
  const claimedAt = new Date().toISOString()
  let claim = admin.from(table).update({ [column]: claimedAt }).eq('id', id).is(column, null)
  if (column === 'staff_notification_sent_at') claim = claim.is('staff_notification_skipped_at', null)
  const { data, error } = await claim.select('id')
  if (error) {
    console.error('approvals email claim failed', column, error)
    return false
  }
  if (!data?.length) return column === 'staff_notification_sent_at' ? staffNoticeWasSent(admin, table, id) : true

  const sent = await sendEmail(to, message, `approvals/${table}/${id}/${column}`)
  if (!sent) {
    const { error: resetError } = await admin.from(table)
      .update({ [column]: null }).eq('id', id).eq(column, claimedAt)
    if (resetError) console.error('approvals email claim reset failed', column, resetError)
  }
  return sent
}

/** A staff lookup or delivery failure must not lose a submitted request. */
export async function notifyStaff(
  admin: SupabaseClient,
  table: ReceiptTable,
  id: string,
  message: EmailMessage,
) {
  try {
    const recipients = await staffRecipients(admin)
    if (!recipients.length) {
      // Record the skip so a replay after someone unmutes cannot send this old notice.
      const { data, error } = await admin.from(table)
        .update({ staff_notification_skipped_at: new Date().toISOString() }).eq('id', id)
        .is('staff_notification_sent_at', null).is('staff_notification_skipped_at', null).select('id')
      if (error) throw error
      return data?.length ? false : await staffNoticeWasSent(admin, table, id)
    }
    return await sendOnce(admin, table, id, recipients, message, 'staff_notification_sent_at')
  } catch (error) {
    console.error('approvals staff notification failed', error)
    return false
  }
}
