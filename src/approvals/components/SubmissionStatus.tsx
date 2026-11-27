import { Badge, type BadgeProps } from '@/components/ui/badge'
import { submissionStatusLabel } from '@/approvals/lib/submissions'

export function SubmissionStatus({ status }: { status: string }) {
  const variant: BadgeProps['variant'] = ['approved', 'deemed_approved', 'reviewed'].includes(status) ? 'accent'
    : status === 'changes_requested' ? 'warning' : status === 'rejected' ? 'destructive'
      : ['received', 'in_review'].includes(status) ? 'pending' : 'secondary'
  return <Badge variant={variant}>{submissionStatusLabel(status)}</Badge>
}
