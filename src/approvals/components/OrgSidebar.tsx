import { ShieldCheck, Trophy } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { TeamCrest } from '@/components/portal/TeamCrest'
import type { Organization } from '@/approvals/lib/queries'

/**
 * Matches TeamSidebar for users with no team, such as league users. It has no
 * compensation figures, because those belong to a club's team record.
 */
export function OrgSidebar({ org }: { org: Organization | null | undefined }) {
  return (
    <aside className="fixed inset-y-0 left-0 z-40 flex w-80 flex-col overflow-y-auto border-r bg-card">
      <div className="relative h-28 shrink-0 bg-gradient-primary px-6 pt-5">
        <p className="font-display text-sm font-semibold uppercase tracking-[0.2em] text-primary-foreground/70">
          USL Team Portal
        </p>
      </div>

      {org && (
        <div className="relative z-10 -mt-14 flex flex-col items-center px-6 text-center">
          <div className="rounded-2xl bg-card px-4 py-3 shadow-soft">
            <TeamCrest initials={org.org_code} className="h-20" />
          </div>
          <h2 className="mt-4 text-[1.75rem] font-bold leading-tight">{org.name}</h2>
          <Badge variant="accent" className="mt-2">
            <Trophy className="h-3.5 w-3.5" />
            {org.league?.name ?? (org.org_type === 'league' ? 'League' : 'Club')}
          </Badge>
        </div>
      )}

      <div className="mt-auto px-6 pb-6 pt-8">
        <div className="flex items-start gap-2 rounded-xl bg-secondary/60 p-3 text-xs text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <p>Submissions go to the USLPA for approval under CBA Article 15.I.</p>
        </div>
      </div>
    </aside>
  )
}
