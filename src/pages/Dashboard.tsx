import { AlertTriangle, UserX } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { PortalStatusScreen as StatusScreen } from '@/components/portal/PortalStatusScreen'
import { LeagueHistogramChart } from '@/components/portal/LeagueHistogramChart'
import { ConfidentialWatermark } from '@/components/portal/ConfidentialWatermark'
import { PlayersTable } from '@/components/portal/PlayersTable'
import { CompensationPreview } from '@/components/portal/CompensationPreview'
import { useAuth } from '@/lib/auth'
import { usePortalTeam } from '@/lib/portal'
import { FunctionError, type TeamSummary } from '@/lib/queries'
import { usePortalAccess } from '@/lib/portal-access'
import { useCompensationScope } from '@/lib/compensation-scope'

export function Dashboard() {
  const { session } = useAuth()
  const summary = usePortalTeam()
  const email = session?.user.email ?? ''
  const scope = useCompensationScope()

  if (scope.preview && (summary.isError || !scope.teamId)) {
    return (
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-10">
        <h1 className="text-4xl font-bold">Compensation overview</h1>
        <CompensationPreview />
        {summary.isError && (
          <div role="alert" className="rounded-xl border bg-card p-6">
            <p className="font-medium">Unable to load this team&apos;s compensation.</p>
            <p className="mt-2 text-sm text-muted-foreground">Choose another team or try loading it again.</p>
            <Button variant="outline" className="mt-4" onClick={() => summary.refetch()}>Try again</Button>
          </div>
        )}
      </div>
    )
  }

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
  const access = usePortalAccess()
  return (
    <div className="relative isolate">
      <ConfidentialWatermark />

      <div className="mx-auto max-w-[1440px] space-y-8 px-4 py-10 sm:px-10">
        <div className="space-y-2">
          <h1 className="text-4xl font-bold">Compensation overview</h1>
          <p className="max-w-2xl text-muted-foreground">
            League-wide distribution of monthly compensation across the {team?.league ?? 'league'}. The band
            containing your club&apos;s average is highlighted.
          </p>
        </div>

        <CompensationPreview />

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

        {!access.data?.admin && <PlayersTable teamName={team?.name ?? ''} />}

        <footer className="pb-4 text-center text-xs text-muted-foreground">
          Confidential · For authorized club personnel only
        </footer>
      </div>
    </div>
  )
}
