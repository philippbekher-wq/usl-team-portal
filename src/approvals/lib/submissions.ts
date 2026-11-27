export * from '../../../supabase/functions/_shared/approvals/dashboard-model.ts'

import { APPROVALS_TIME_ZONE } from '@/approvals/lib/rules'

export function submissionDate(iso: string) {
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: APPROVALS_TIME_ZONE }).format(new Date(iso))
}
export function calendarDate(iso: string | null) {
  if (!iso) return 'Not provided'
  return new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`))
}
