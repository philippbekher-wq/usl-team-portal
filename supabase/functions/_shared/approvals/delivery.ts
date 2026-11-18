import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

import { type EmailMessage, sendEmail } from './email.ts'

type ReceiptTable = 'approvals_submissions' | 'approvals_year_end_batches'
type SentColumn = 'confirmation_email_sent_at' | 'staff_notification_sent_at'

/** The review portal's active membership list is the source of USLPA recipients. */
export async function staffRecipients(admin: SupabaseClient): Promise<string[]> {
  const { data: staff, error } = await admin
    .from('approvals_review_staff')
    .select('user_id')
    .eq('is_active', true)
  if (error) throw error
  const emails = await Promise.all((staff ?? []).map(async ({ user_id }) => {
    const { data, error: userError } = await admin.auth.admin.getUserById(user_id)
    if (userError) throw userError
    return data.user?.email?.trim().toLowerCase() ?? ''
  }))
  return [...new Set(emails.filter(Boolean))]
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
  const { data, error } = await admin.from(table)
    .update({ [column]: claimedAt }).eq('id', id).is(column, null).select('id')
  if (error) {
    console.error('approvals email claim failed', column, error)
    return false
  }
  if (!data?.length) return true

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
      console.error('approvals staff notification has no active USLPA recipients')
      return false
    }
    return await sendOnce(admin, table, id, recipients, message, 'staff_notification_sent_at')
  } catch (error) {
    console.error('approvals staff notification failed', error)
    return false
  }
}
