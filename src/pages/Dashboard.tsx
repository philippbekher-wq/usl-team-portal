import type { ReactNode } from 'react'
import { AlertTriangle, LogOut, UserX } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { LeagueHistogramChart } from '@/components/portal/LeagueHistogramChart'
import { ConfidentialWatermark } from '@/components/portal/ConfidentialWatermark'
import { PlayersTable } from '@/components/portal/PlayersTable'
import { useAuth } from '@/lib/auth'
import { usePortalTeam } from '@/lib/portal'
import { FunctionError, type TeamSummary } from '@/lib/queries'

function StatusScreen({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  const { signOut } = useAuth()
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-12">
      <Card className="w-full max-w-md p-10">
        <div className="mb-6 flex h-11 w-11 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
          {icon}
        </div>
        <h1 className="text-3xl font-bold">{title}</h1>
        <div className="mt-2 text-muted-foreground">{children}</div>
        <Button variant="outline" className="mt-8" onClick={signOut}>
          <LogOut />
          Sign out
        </Button>
      </Card>
    </main>
  )
}

// Team name, league and averages come from Airtable; charts and the players
// table are still mock data.
export function Dashboard() {
  const { session } = useAuth()
  const summary = usePortalTeam()
  const email = session?.user.email ?? ''

  if (summary.error instanceof FunctionError && summary.error.code === 'no_team') {
    return (
      <StatusScreen icon={<UserX className="h-5 w-5" />} title="No club linked yet">
        You&apos;re signed in as <span className="font-medium text-foreground">{email}</span>, but
        your account isn&apos;t linked to a club. Ask your league administrator to set it up.
      </StatusScreen>
    )
  }
  if (summary.isError) {
    return (
      <StatusScreen icon={<AlertTriangle className="h-5 w-5" />} title="Couldn't load your club">
        <p>Something went wrong fetching your club&apos;s data. Try again in a moment.</p>
        <Button className="mt-6" onClick={() => summary.refetch()}>
          Try again
        </Button>
      </StatusScreen>
    )
  }

  return <DashboardView team={summary.data} />
}

function DashboardView({ team }: { team: TeamSummary | undefined }) {
  return (
    <div className="relative isolate">
      <ConfidentialWatermark />

      <div className="mx-auto max-w-[1440px] space-y-8 px-10 py-10">
        <div className="space-y-2">
          <h1 className="text-4xl font-bold">Compensation overview</h1>
          <p className="max-w-2xl text-muted-foreground">
            League-wide distribution of monthly compensation across the {team?.league ?? 'league'}. The band
            containing your club&apos;s average is highlighted.
          </p>
        </div>

        <section className="grid gap-6 xl:grid-cols-2">
          <LeagueHistogramChart
            metric="base_compensation"
            title="Base Compensation"
            teamName={team?.name ?? ''}
            teamAverage={team?.averageBaseCompensation ?? null}
          />
          <LeagueHistogramChart
            metric="salary"
            title="Salary"
            teamName={team?.name ?? ''}
            teamAverage={team?.averageSalary ?? null}
          />
        </section>

        <PlayersTable teamName={team?.name ?? ''} />

        <footer className="pb-4 text-center text-xs text-muted-foreground">
          Confidential · For authorized club personnel only
        </footer>
      </div>
    </div>
  )
}
