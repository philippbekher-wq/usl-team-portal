export type TeamSubmissionItem = {
  id: string
  kind: 'submission' | 'year_end'
  code: string
  status: string
  seasonYear: number
  receivedAt: string
  replyBy: string | null
  mediaType: string | null
  materialType: string
  track: string | null
  version: number
  isTemplate: boolean
  templateCode: string | null
  priorSubmission: { id: string; code: string } | null
}
export type TeamSubmissionFile = {
  id: string; name: string; storagePath: string | null; externalUrl: string | null; mimeType: string | null; sizeBytes: number | null
}
export type TeamSubmissionDetail = TeamSubmissionItem & {
  submittedByEmail: string
  feedback: string | null
  decidedAt: string | null
  players: string[]
  sponsors: string[]
  affiliates: string[]
  files: TeamSubmissionFile[]
  folderUrl: string | null
  usage: {
    alreadyUsed: boolean; platforms: string[]; channels: string[]; other: string | null
    firstUseDate: string | null; runThroughDate: string | null; videoLengthSeconds: number | null; playerTimestamps: string | null
  } | null
  product: { kind: string; type: string | null; quantity: number | null; licensee: string | null; distributionDate: string | null; event: string | null } | null
}
export const SUBMISSION_STATUS_LABELS: Record<string, string> = {
  received: 'Received', in_review: 'In review', approved: 'Approved', deemed_approved: 'Deemed approved',
  changes_requested: 'Changes requested', rejected: 'Disapproved', reviewed: 'Reviewed',
}
export const submissionStatusLabel = (status: string) => SUBMISSION_STATUS_LABELS[status] ?? 'Unknown status'
export const submissionPath = (item: Pick<TeamSubmissionItem, 'id' | 'kind'>) =>
  `/approvals/${item.kind === 'year_end' ? 'batches' : 'submissions'}/${encodeURIComponent(item.id)}`

export function templateExpired(item: TeamSubmissionItem, now = new Date()) {
  const year = Number(new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: 'America/New_York' }).format(now))
  return item.isTemplate && !!item.templateCode && ['approved', 'deemed_approved'].includes(item.status) && item.seasonYear < year
}
export function filterTeamSubmissions(items: TeamSubmissionItem[], search: string, status = 'all', year = 'all') {
  const needle = search.trim().toLowerCase()
  return items.filter(item => (status === 'all' || item.status === status)
    && (year === 'all' || item.seasonYear === Number(year))
    && (!needle || [item.code, item.materialType, item.mediaType, item.templateCode, item.kind === 'year_end' ? 'year-end batch' : ''].some(value => value?.toLowerCase().includes(needle))))
}
export function teamSubmissionTotals(items: TeamSubmissionItem[]) {
  return {
    total: items.length, received: items.filter(item => item.status === 'received' || item.status === 'in_review').length,
    approved: items.filter(item => item.status === 'approved' || item.status === 'deemed_approved').length,
    changes: items.filter(item => item.status === 'changes_requested').length,
  }
}
