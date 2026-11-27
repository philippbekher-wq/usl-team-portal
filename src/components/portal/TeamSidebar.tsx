import { useState } from 'react'
import { ShieldCheck, Trophy } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { StatCard } from '@/components/portal/StatCard'
import { TeamCrest } from '@/components/portal/TeamCrest'
import type { TeamSummary } from '@/lib/queries'
import { usePortalAccess } from '@/lib/portal-access'
import { hasPortalFeature } from '@/lib/portal-access-rules'

type TeamSidebarProps = {
  /** undefined while the team is loading. */
  team: TeamSummary | undefined
}

const initials = (name: string) =>
  name
    .replace(/\b(FC|SC)\b/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

function TeamLogo({ team }: { team: TeamSummary }) {
  const [failed, setFailed] = useState(false)
  if (!team.logoUrl || failed) {
    return <TeamCrest initials={initials(team.name)} className="h-20" />
  }
  return (
    <img
      src={team.logoUrl}
      alt={`${team.name} logo`}
      className="h-20 w-20 object-contain"
      onError={() => setFailed(true)}
    />
  )
}

export function TeamSidebar({ team }: TeamSidebarProps) {
  const access = usePortalAccess()
  const canViewCompensation = access.isSuccess && hasPortalFeature(access.data, 'compensation_overview')
  return (
    <aside className="relative z-40 flex w-full flex-col border-b bg-card lg:fixed lg:inset-y-0 lg:left-0 lg:w-80 lg:overflow-y-auto lg:border-b-0 lg:border-r">
      <div className="relative h-28 shrink-0 bg-gradient-primary px-6 pt-5">
        <p className="font-display text-sm font-semibold uppercase tracking-[0.2em] text-primary-foreground/70">
          USL Team Portal
        </p>
      </div>

      <div className="relative z-10 -mt-14 flex flex-col items-center px-6 text-center">
        <div className="rounded-2xl bg-card px-4 py-3 shadow-soft">
          {team ? (
            <TeamLogo key={team.logoUrl} team={team} />
          ) : (
            <Skeleton className="h-20 w-[70px]" />
          )}
        </div>
        {team ? (
          <h2 className="mt-4 text-[1.75rem] font-bold leading-tight">{team.name}</h2>
        ) : (
          <Skeleton className="mt-5 h-8 w-52" />
        )}
        {!team && <Skeleton className="mt-3 h-5 w-36" />}
        {team?.league && (
          <Badge variant="accent" className="mt-2">
            <Trophy className="h-3.5 w-3.5" />
            {team.league}
          </Badge>
        )}
      </div>

      {canViewCompensation && (
        <>
          <div className="mx-6 my-6 h-px bg-border" />
          <div className="flex flex-col gap-4 px-6 sm:grid sm:grid-cols-2 lg:flex lg:flex-col">
            <StatCard label="Average Base Compensation" value={team?.averageBaseCompensation} />
            <StatCard label="Average Salary" value={team?.averageSalary} />
          </div>
        </>
      )}

      <div className="mt-auto px-6 pb-6 pt-8">
        <div className="flex items-start gap-2 rounded-xl bg-secondary/60 p-3 text-xs text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <p>Shared under the USL data-sharing agreement. Do not distribute outside your club.</p>
        </div>
      </div>
    </aside>
  )
}
