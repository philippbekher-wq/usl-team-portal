import type { Organization } from '@/approvals/lib/queries'
import { useAuth } from '@/lib/auth'

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words text-sm font-medium">{value}</dd>
    </div>
  )
}

/** Who this submission is from. It comes from the account, so it isn't editable. */
export function OrgSummary({ org }: { org: Organization }) {
  const { session } = useAuth()
  const isClub = org.org_type === 'club'
  return (
    <section aria-label="Submitting as" className="rounded-2xl border bg-secondary/40 p-5">
      <dl className="grid grid-cols-[minmax(0,3fr)_minmax(0,3fr)_minmax(0,4fr)_minmax(0,5fr)] gap-6">
        <Item label="Organization type" value={isClub ? 'Club' : 'League'} />
        <Item label="League" value={org.league?.name ?? (isClub ? '—' : org.name)} />
        <Item label="Club" value={isClub ? org.name : '—'} />
        <Item label="Submitter" value={session?.user.email ?? ''} />
      </dl>
    </section>
  )
}
