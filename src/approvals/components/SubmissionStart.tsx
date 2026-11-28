import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, Check, ChevronsUpDown, ExternalLink, Loader2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useOrg } from '@/approvals/components/ApprovalsLayout'
import { SubmissionStatus } from '@/approvals/components/SubmissionStatus'
import { ChoiceGroup, Field, Notice } from '@/approvals/components/form/primitives'
import { useTeamRevision, useTeamSubmissions } from '@/approvals/lib/queries'
import { EMPTY_SUBMISSION, normalizeRevisionId, type SubmissionInput } from '@/approvals/lib/rules'
import { submissionDate, type TeamSubmissionItem } from '@/approvals/lib/submissions'
import type { TeamRevision } from '../../../supabase/functions/_shared/approvals/revision-model.ts'

export type SubmissionStartValue = { input: SubmissionInput; revision: TeamRevision | null }

export function RevisionSummary({ revision }: { revision: TeamRevision }) {
  return <Card className="space-y-4 p-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="break-words text-xl">Resubmission of <span className="font-mono">{revision.code}</span></h2><SubmissionStatus status={revision.status} /></div>
    <p className="text-sm text-muted-foreground">Previous version {revision.version}. Review the copied answers and dates, then add your revised artwork in Files.</p>
    {revision.feedback && <div className="space-y-2 rounded-xl border bg-secondary/40 p-4"><h3 className="text-lg font-semibold">Feedback</h3><p className="whitespace-pre-wrap break-words text-sm">{revision.feedback}</p></div>}
    {revision.warnings.length > 0 && <Notice variant="warning"><ul className="list-disc space-y-1 pl-4">{revision.warnings.map(message => <li key={message}>{message}</li>)}</ul></Notice>}
    <Button asChild variant="outline" size="sm"><Link to={`/approvals/submissions/${revision.id}`} target="_blank" rel="noopener noreferrer">View previous submission <ExternalLink /></Link></Button>
    {revision.previousFiles.length > 0 && <p className="text-xs text-muted-foreground">Previous files and links are available in that submission. Add the revised files or links to this resubmission.</p>}
  </Card>
}

function SubmissionPicker({ items, value, onChange }: { items: TeamSubmissionItem[]; value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false), [search, setSearch] = useState('')
  const current = items.find(item => item.id === value)
  const filtered = items.filter(item => `${item.code} ${item.materialType} ${item.status.replaceAll('_', ' ')}`.toLowerCase().includes(search.trim().toLowerCase()))
  return <Popover open={open} onOpenChange={value => { setOpen(value); if (!value) setSearch('') }}>
    <PopoverTrigger asChild><Button id="prior-submission" variant="outline" role="combobox" aria-expanded={open} className="w-full justify-between font-normal"><span className="truncate">{current?.code ?? 'Choose a previous submission'}</span><ChevronsUpDown className="shrink-0 text-muted-foreground" /></Button></PopoverTrigger>
    <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0"><Command shouldFilter={false}>
      <CommandInput placeholder="Search ID or material type…" value={search} onValueChange={setSearch} />
      <CommandList><CommandEmpty>No matching submissions.</CommandEmpty>
        {filtered.slice(0, 50).map(item => <CommandItem key={item.id} value={item.id} onSelect={() => { onChange(item.id); setOpen(false); setSearch('') }} className="items-start py-3">
          <Check className={`mt-0.5 h-4 w-4 shrink-0 ${value === item.id ? 'text-accent' : 'invisible'}`} />
          <div className="min-w-0 flex-1 space-y-1"><p className="break-all font-mono text-xs font-semibold">{item.code}</p><p className="break-words text-xs text-muted-foreground">{item.materialType} · Version {item.version} · {submissionDate(item.receivedAt)}</p><SubmissionStatus status={item.status} /></div>
        </CommandItem>)}
        {filtered.length > 50 && <p className="px-4 py-3 text-xs text-muted-foreground">Showing 50 matches. Search to narrow the list.</p>}
      </CommandList>
    </Command></PopoverContent>
  </Popover>
}

function ResubmissionStart({ onStart }: { onStart: (value: SubmissionStartValue) => void }) {
  const org = useOrg()
  const history = useTeamSubmissions(org.id)
  const [params] = useSearchParams()
  const requestedCode = normalizeRevisionId(params.get('revision') ?? '')
  const [chosen, setChosen] = useState<string | null>(null)
  const items = useMemo(() => (history.data?.submissions ?? []).filter(item => item.kind === 'submission').sort((a, b) => {
    const needsChanges = (status: string) => ['changes_requested', 'rejected'].includes(status) ? 0 : 1
    return needsChanges(a.status) - needsChanges(b.status) || b.receivedAt.localeCompare(a.receivedAt)
  }), [history.data])
  const selected = chosen ?? items.find(item => item.code === requestedCode)?.id ?? ''
  const revision = useTeamRevision(org.id, selected)
  return <div className="space-y-5">
    {history.isPending && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading your team's submissions…</p>}
    {history.isError && <div role="alert" className="space-y-3"><p className="text-sm text-destructive">Couldn't load previous submissions.</p><Button variant="outline" onClick={() => history.refetch()}>Try again</Button></div>}
    {history.isSuccess && !items.length && <Notice>No previous submissions are available for your team. Choose New submission to start a request.</Notice>}
    {history.isSuccess && items.length > 0 && <>
      <Field label="Select a previous submission" htmlFor="prior-submission" required help="Choose any of your team's requests. Requests needing changes appear first.">
        <SubmissionPicker items={items} value={selected} onChange={setChosen} />
      </Field>
      {requestedCode && chosen === null && !selected && <Notice variant="warning">The linked submission is not available for your team. Choose a previous submission from the list.</Notice>}
      {selected && revision.isPending && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading previous answers…</p>}
      {selected && revision.isError && <div role="alert" className="space-y-3"><p className="text-sm text-destructive">Couldn't load this submission. Refresh it or choose another request.</p><Button variant="outline" onClick={() => revision.refetch()}>Retry previous submission</Button></div>}
      {selected && revision.isSuccess && <RevisionSummary revision={revision.data.revision} />}
      <Button variant="hero" disabled={!selected || !revision.isSuccess || revision.isFetching} onClick={() => { if (revision.data) onStart({ input: structuredClone(revision.data.revision.input), revision: revision.data.revision }) }}>Continue with resubmission <ArrowRight /></Button>
    </>}
  </div>
}

export function SubmissionStart({ onStart }: { onStart: (value: SubmissionStartValue) => void }) {
  const [params] = useSearchParams()
  const [kind, setKind] = useState<'new' | 'resubmission' | ''>(() => params.has('revision') ? 'resubmission' : '')
  return <section className="space-y-6" aria-labelledby="submission-start-title">
    <Card className="space-y-6 p-6">
      <h2 id="submission-start-title" className="text-2xl font-semibold">Start a submission</h2>
      <fieldset className="space-y-3"><legend className="mb-3 text-sm font-medium">Is this a new submission or a resubmission?</legend>
        <ChoiceGroup name="submission-kind" value={kind} columns={2} onChange={setKind} options={[{ value: 'new', label: 'New submission' }, { value: 'resubmission', label: 'Resubmission' }]} />
      </fieldset>
      {kind === 'new' && <div className="space-y-4"><p className="text-sm text-muted-foreground">Start a new request for image rights approval.</p><Button variant="hero" onClick={() => onStart({ input: structuredClone(EMPTY_SUBMISSION), revision: null })}>Continue with new submission <ArrowRight /></Button></div>}
      {kind === 'resubmission' && <ResubmissionStart onStart={onStart} />}
    </Card>
  </section>
}
