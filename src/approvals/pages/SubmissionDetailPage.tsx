import { useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ExternalLink, FileText, Loader2, RefreshCw } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useOrg } from '@/approvals/components/ApprovalsLayout'
import { SubmissionStatus } from '@/approvals/components/SubmissionStatus'
import { Notice } from '@/approvals/components/form/primitives'
import { ApprovalsError, useTeamSubmission } from '@/approvals/lib/queries'
import { APPROVALS_TIME_ZONE, BUCKET, formatDeadline, isHttpUrl, mediaTypeLabel, PLATFORM_CONTROL_OPTIONS, PRODUCT_KINDS, TRACK_LABELS, USAGE_CHANNELS, type Track } from '@/approvals/lib/rules'
import { calendarDate, submissionDate, templateExpired, type TeamSubmissionFile } from '@/approvals/lib/submissions'
import { supabase } from '@/lib/supabase'

function Value({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0 space-y-1.5"><dt className="text-xs font-medium text-muted-foreground">{label}</dt><dd className="break-words text-sm">{children || 'Not provided'}</dd></div>
}
function Section({ title, children }: { title: string; children: ReactNode }) {
  return <Card className="space-y-5 p-5 sm:p-6"><h3 className="text-2xl font-semibold">{title}</h3>{children}</Card>
}
function FileEntry({ file }: { file: TeamSubmissionFile }) {
  const [opening, setOpening] = useState(false)
  const [ready, setReady] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const external = file.externalUrl && isHttpUrl(file.externalUrl) ? file.externalUrl : null
  async function open() {
    if (!file.storagePath) return
    const popup = window.open('about:blank', '_blank')
    if (popup) popup.opener = null
    setOpening(true); setFailed(false)
    try {
      // Authenticated Storage checks this user's current team/feature permission.
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(file.storagePath, 60)
      if (error || !data || !isHttpUrl(data.signedUrl)) throw new Error('file_unavailable')
      if (popup) popup.location.replace(data.signedUrl)
      else setReady(data.signedUrl)
    } catch { popup?.close(); setFailed(true) }
    finally { setOpening(false) }
  }
  return (
    <li className="rounded-xl border p-4">
      <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-start gap-3"><FileText className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" /><div className="min-w-0"><p className="break-all text-sm font-medium">{file.name}</p>{file.sizeBytes !== null && <p className="mt-1 text-xs text-muted-foreground">{file.sizeBytes < 1024 * 1024 ? `${Math.max(1, Math.round(file.sizeBytes / 1024))} KB` : `${(file.sizeBytes / 1024 / 1024).toFixed(1)} MB`}</p>}</div></div>
        {external || ready ? <Button asChild variant="outline" size="sm"><a href={external ?? ready!} target="_blank" rel="noopener noreferrer">Open file <ExternalLink /></a></Button> : file.storagePath ? <Button variant="outline" size="sm" disabled={opening} onClick={open}>{opening ? <Loader2 className="animate-spin" /> : <ExternalLink />} {opening ? 'Opening…' : 'Open file'}</Button> : <span className="text-xs text-muted-foreground">Link unavailable</span>}
      </div>
      {ready && <p className="mt-2 text-xs text-muted-foreground">Your file is ready. Use Open file to continue.</p>}
      {failed && <p role="alert" className="mt-2 text-sm text-destructive">Couldn't open this file. Try again.</p>}
    </li>
  )
}

export default function SubmissionDetailPage({ kind = 'submission' }: { kind?: 'submission' | 'year_end' }) {
  const org = useOrg()
  const { id = '' } = useParams()
  const query = useTeamSubmission(org.id, id, kind)
  const item = query.data?.submission
  const missing = query.error instanceof ApprovalsError && ['not_found', 'bad_request'].includes(query.error.code)
  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><Button asChild variant="ghost" size="sm"><Link to="/approvals"><ArrowLeft /> Team submissions</Link></Button><Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => query.refetch()}><RefreshCw className={query.isFetching ? 'animate-spin' : ''} /> Refresh status</Button></div>
      {query.isPending && <Card role="status" className="flex items-center gap-3 p-8 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /> Loading submission…</Card>}
      {query.isError && <Card className="space-y-3 p-6" role="alert"><h2 className="text-2xl font-semibold">{missing ? 'Submission not found' : "Couldn't load this submission"}</h2><p className="text-muted-foreground">{missing ? "This link isn't available for your team. Return to Team submissions to find your records." : 'Try again to load the latest status.'}</p>{!missing && <Button variant="outline" onClick={() => query.refetch()}>Try again</Button>}</Card>}
      {item && !query.isError && (
        <>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 space-y-3"><h2 className="break-all font-mono text-2xl font-bold sm:text-3xl">{item.code}</h2><p className="text-muted-foreground">{item.materialType}{item.mediaType ? ` · ${mediaTypeLabel(item.mediaType)}` : ''}</p><div className="flex flex-wrap gap-2"><SubmissionStatus status={item.status} />{item.isTemplate && <Badge variant="secondary">Template</Badge>}{item.version > 1 && <Badge variant="outline">Version {item.version}</Badge>}</div></div>
            {item.kind === 'submission' && ['changes_requested', 'rejected'].includes(item.status) && <Button asChild variant="hero"><Link to={`/approvals/new?revision=${encodeURIComponent(item.code)}`}>Submit a revision</Link></Button>}
          </div>
          {item.templateCode && ['approved', 'deemed_approved'].includes(item.status) && <Notice variant={templateExpired(item) ? 'warning' : 'info'}><p className="font-medium">Template {item.templateCode}</p><p className="mt-1">{templateExpired(item) ? `This template's calendar-year approval expired on December 31, ${item.seasonYear}.` : `Approved for unchanged use through December 31, ${item.seasonYear}.`}</p></Notice>}
          <Card className="p-5 sm:p-6"><dl className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4"><Value label="Received">{formatDeadline(item.receivedAt)}</Value><Value label="USLPA reply by">{item.replyBy ? formatDeadline(item.replyBy) : item.kind === 'year_end' ? 'Year-end review' : 'No per-item deadline'}</Value><Value label="Submitted by">{item.submittedByEmail}</Value><Value label={item.kind === 'year_end' ? 'Season' : 'Track'}>{item.track ? TRACK_LABELS[item.track as Track] ?? item.track : item.seasonYear}</Value></dl></Card>
          {item.feedback && <Section title="Feedback"><p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{item.feedback}</p>{item.decidedAt && <p className="text-xs text-muted-foreground">USLPA response · {formatDeadline(item.decidedAt)}</p>}</Section>}
          {item.priorSubmission && <p className="text-sm text-muted-foreground">Revision of <Link className="font-mono font-medium text-primary underline underline-offset-4" to={`/approvals/submissions/${item.priorSubmission.id}`}>{item.priorSubmission.code}</Link></p>}
          {item.kind === 'year_end' && <Section title="Year-end batch"><dl className="grid gap-6 sm:grid-cols-2"><Value label="Season">{item.seasonYear}</Value><Value label="Review status"><SubmissionStatus status={item.status} /></Value>{item.decidedAt && <Value label="Reviewed">{submissionDate(item.decidedAt)}</Value>}</dl>{item.folderUrl && isHttpUrl(item.folderUrl) && <Button asChild variant="outline"><a href={item.folderUrl} target="_blank" rel="noopener noreferrer">Open submitted folder <ExternalLink /></a></Button>}{item.status === 'changes_requested' && <p className="text-sm text-muted-foreground">Contact USLPA for feedback on this batch.</p>}</Section>}
          {item.kind === 'submission' && <div className="grid gap-6 lg:grid-cols-2"><Section title="Sponsors and players"><dl className="space-y-5"><Value label="Sponsors">{item.sponsors.join(', ') || 'None listed'}</Value><Value label="Players depicted">{item.players.join(', ') || 'None listed'}</Value>{item.affiliates.length > 0 && <Value label="Affiliates">{item.affiliates.join(', ')}</Value>}</dl></Section>{item.usage && <Section title="Approval details"><dl className="grid gap-5 sm:grid-cols-2"><Value label="Already in use">{item.usage.alreadyUsed ? 'Yes' : 'No'}</Value><Value label="Season">{item.seasonYear}</Value><Value label="First use">{calendarDate(item.usage.firstUseDate)}</Value><Value label="Run through">{calendarDate(item.usage.runThroughDate)}</Value>{item.mediaType === 'video' && <><Value label="Video length">{item.usage.videoLengthSeconds ? `${Math.floor(item.usage.videoLengthSeconds / 60)}:${String(item.usage.videoLengthSeconds % 60).padStart(2, '0')}` : null}</Value><Value label="Player timestamps">{item.usage.playerTimestamps}</Value></>}</dl></Section>}</div>}
          {item.usage && !item.product && <Section title="Usage"><dl className="space-y-5"><Value label="Whose platform">{item.usage.platforms.map(value => PLATFORM_CONTROL_OPTIONS.find(option => option.value === value)?.label ?? value).join(', ')}</Value><Value label="Usage channels">{item.usage.channels.map(value => USAGE_CHANNELS.find(option => option.value === value)?.label ?? value).join(', ')}</Value>{item.usage.other && <Value label="Other usage">{item.usage.other}</Value>}</dl></Section>}
          {item.product && <Section title="Product details"><dl className="grid gap-5 sm:grid-cols-2"><Value label="Category">{PRODUCT_KINDS.find(value => value.value === item.product?.kind)?.label ?? item.product.kind}</Value><Value label="Product type">{item.product.type}</Value><Value label="Estimated quantity">{item.product.quantity?.toLocaleString('en-US')}</Value><Value label="Licensee">{item.product.licensee}</Value><Value label="Distribution date">{calendarDate(item.product.distributionDate)}</Value><Value label="Event or location">{item.product.event}</Value></dl></Section>}
          <Section title={item.kind === 'year_end' ? 'Submitted index' : 'Submitted files and links'}>{item.files.length ? <ul className="space-y-3">{item.files.map(file => <FileEntry key={file.id} file={file} />)}</ul> : <p className="text-sm text-muted-foreground">No files or links are recorded for this submission.</p>}</Section>
          <p className="text-xs text-muted-foreground">Times are shown in {APPROVALS_TIME_ZONE}. Status refreshes automatically.</p>
        </>
      )}
    </section>
  )
}
