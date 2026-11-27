import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ClipboardList, Loader2, Plus, RefreshCw, Search } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { useOrg } from '@/approvals/components/ApprovalsLayout'
import { SubmissionStatus } from '@/approvals/components/SubmissionStatus'
import { useTeamSubmissions } from '@/approvals/lib/queries'
import { formatDeadline, mediaTypeLabel } from '@/approvals/lib/rules'
import { filterTeamSubmissions, submissionDate, submissionPath, SUBMISSION_STATUS_LABELS, teamSubmissionTotals, templateExpired, type TeamSubmissionItem } from '@/approvals/lib/submissions'

function SubmissionRow({ item }: { item: TeamSubmissionItem }) {
  return (
    <Link to={submissionPath(item)} aria-label={`View ${item.code}`} className="block space-y-3 border-t p-5 transition-smooth first:border-t-0 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:p-6 xl:grid xl:grid-cols-[1.4fr_1.1fr_0.8fr_1.1fr_auto] xl:items-start xl:gap-5 xl:space-y-0">
      <div className="min-w-0 space-y-1.5">
        <p className="break-all font-mono text-sm font-semibold">{item.code}</p>
        <p className="text-sm text-muted-foreground">{item.materialType}{item.mediaType ? ` · ${mediaTypeLabel(item.mediaType)}` : ''}</p>
        <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
          {item.version > 1 && <span>Revision · Version {item.version}</span>}
          {item.isTemplate && <span>Template</span>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 xl:flex-col xl:items-start">
        <SubmissionStatus status={item.status} />
        {templateExpired(item) && <Badge variant="destructive">Template expired</Badge>}
      </div>
      <div className="text-sm"><p className="mb-1 text-xs text-muted-foreground xl:hidden">Received</p>{submissionDate(item.receivedAt)}</div>
      <div className="text-sm"><p className="mb-1 text-xs text-muted-foreground xl:hidden">USLPA reply by</p>{item.replyBy ? formatDeadline(item.replyBy) : <span className="text-muted-foreground">{item.kind === 'year_end' ? 'Year-end review' : 'No per-item deadline'}</span>}</div>
      <span className="flex items-center gap-1 text-sm font-medium text-primary">View details <ArrowRight className="h-4 w-4" /></span>
    </Link>
  )
}

export default function SubmissionsPage() {
  const org = useOrg()
  const query = useTeamSubmissions(org.id)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [year, setYear] = useState('all')
  const [visible, setVisible] = useState(25)
  const items = query.data?.submissions ?? []
  const totals = teamSubmissionTotals(items)
  const filtered = filterTeamSubmissions(items, search, status, year)
  const reset = () => { setSearch(''); setStatus('all'); setYear('all'); setVisible(25) }

  return (
    <section className="space-y-6" aria-labelledby="team-submissions-title">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1"><h2 id="team-submissions-title" className="text-3xl font-bold">Team submissions</h2><p className="text-sm text-muted-foreground">All requests and revisions submitted by your team, newest first.</p></div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={query.isFetching} onClick={() => query.refetch()}><RefreshCw className={query.isFetching ? 'animate-spin' : ''} /> Refresh submissions</Button>
          <Button asChild variant="hero"><Link to="/approvals/new"><Plus /> Create submission</Link></Button>
        </div>
      </div>
      {query.isPending && <Card className="flex items-center gap-3 p-8 text-muted-foreground" role="status"><Loader2 className="h-5 w-5 animate-spin" /> Loading team submissions…</Card>}
      {query.isError && <Card role="alert" className="space-y-3 p-6"><h3 className="text-xl">Couldn't load submissions</h3><p className="text-sm text-muted-foreground">Try again to load your team's latest statuses.</p><Button variant="outline" onClick={() => query.refetch()}>Try again</Button></Card>}
      {query.isSuccess && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {([['Total submissions', totals.total], ['Received / in review', totals.received], ['Approved', totals.approved], ['Changes requested', totals.changes]] as const).map(([label, value]) => <Card key={label} className="space-y-2 p-4 sm:p-5"><p className="text-xs font-medium text-muted-foreground">{label}</p><p className="font-display text-3xl font-bold tabular-nums">{value}</p></Card>)}
          </div>
          {!items.length ? (
            <Card className="space-y-4 p-8 text-center sm:p-12">
              <ClipboardList className="mx-auto h-8 w-8 text-muted-foreground" /><h3 className="text-2xl">No submissions yet</h3>
              <p className="text-muted-foreground">Your team's submissions and their statuses will appear here.</p>
              <Button asChild variant="hero"><Link to="/approvals/new">Create your first submission <ArrowRight /></Link></Button>
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <div className="grid gap-4 p-5 sm:p-6 lg:grid-cols-[1.6fr_1fr_0.8fr]">
                <div className="space-y-2"><label htmlFor="submission-search" className="text-sm font-medium">Find a submission</label><div className="relative"><Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input id="submission-search" type="search" placeholder="Search ID or material type" className="pl-9" value={search} onChange={event => { setSearch(event.target.value); setVisible(25) }} /></div></div>
                <div className="space-y-2"><label htmlFor="submission-status" className="text-sm font-medium">Status</label><NativeSelect id="submission-status" value={status} onChange={event => { setStatus(event.target.value); setVisible(25) }}><option value="all">All statuses</option>{Object.entries(SUBMISSION_STATUS_LABELS).map(([code, label]) => <option key={code} value={code}>{label}</option>)}</NativeSelect></div>
                <div className="space-y-2"><label htmlFor="submission-year" className="text-sm font-medium">Year</label><NativeSelect id="submission-year" value={year} onChange={event => { setYear(event.target.value); setVisible(25) }}><option value="all">All years</option>{[...new Set(items.map(item => item.seasonYear))].sort((a, b) => b - a).map(value => <option key={value} value={value}>{value}</option>)}</NativeSelect></div>
              </div>
              <div className="hidden grid-cols-[1.4fr_1.1fr_0.8fr_1.1fr_auto] gap-5 border-y bg-secondary/40 px-6 py-3 text-xs font-medium text-muted-foreground xl:grid" aria-hidden="true"><span>Submission</span><span>Status</span><span>Received</span><span>USLPA reply by</span><span className="w-24" /></div>
              <div>{filtered.slice(0, visible).map(item => <SubmissionRow key={`${item.kind}:${item.id}`} item={item} />)}</div>
              {!filtered.length && <div className="space-y-3 border-t p-8 text-center"><p className="font-medium">No matching submissions</p><Button variant="outline" onClick={reset}>Clear filters</Button></div>}
              {filtered.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-4 text-xs text-muted-foreground sm:px-6"><span>Showing {Math.min(visible, filtered.length)} of {filtered.length} submissions</span>{visible < filtered.length && <Button variant="outline" size="sm" onClick={() => setVisible(value => value + 25)}>Show more</Button>}<span>Statuses refresh automatically.</span></div>}
            </Card>
          )}
        </>
      )}
    </section>
  )
}
