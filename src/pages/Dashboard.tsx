import { lazy, Suspense, type ReactNode } from 'react'
import { AlertTriangle, ChevronRight, Lock, LogOut, UserX } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { LeagueHistogramChart } from '@/components/portal/LeagueHistogramChart'
import { ConfidentialWatermark } from '@/components/portal/ConfidentialWatermark'
import { PlayersTable } from '@/components/portal/PlayersTable'
import { TeamSidebar } from '@/components/portal/TeamSidebar'
import { FullPageSpinner, useAuth } from '@/lib/auth'
import { FunctionError, useTeamSummary, type TeamSummary } from '@/lib/queries'

// Image Rights Approvals. With the flag off these are null, so none of it ships
// and this page renders exactly as it did before the feature.
const PortalTabs =
  import.meta.env.VITE_FEATURE_APPROVALS === 'true' ? lazy(() => import('@/approvals/components/PortalTabs')) : null
const OrgUserExit =
  import.meta.env.VITE_FEATURE_APPROVALS === 'true' ? lazy(() => import('@/approvals/components/OrgUserExit')) : null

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
  const summary = useTeamSummary()
  const email = session?.user.email ?? ''

  if (summary.error instanceof FunctionError && summary.error.code === 'no_team') {
    const noClub = (
      <StatusScreen icon={<UserX className="h-5 w-5" />} title="No club linked yet">
        You&apos;re signed in as <span className="font-medium text-foreground">{email}</span>, but
        your account isn&apos;t linked to a club. Ask your league administrator to set it up.
      </StatusScreen>
    )
    if (!OrgUserExit) return noClub
    // League users have no team, so they go to the one tab that applies to them.
    return (
      <Suspense fallback={<FullPageSpinner />}>
        <OrgUserExit fallback={noClub} />
      </Suspense>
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

  return <DashboardView team={summary.data} email={email} />
}

// USL seasons run within a calendar year, so the current year is the season.
const season = new Date().getFullYear()

function DashboardView({ team, email }: { team: TeamSummary | undefined; email: string }) {
  const { signOut } = useAuth()

  return (
    <div className="min-h-screen">
      <TeamSidebar team={team} />

      <main className="pl-80">
        <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur">
          <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between px-10">
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm">
              <a href="#" className="text-muted-foreground transition-smooth hover:text-foreground">
                Teams
              </a>
              <ChevronRight className="h-4 w-4 text-muted-foreground/60" />
              {team ? (
                <span className="font-medium">{team.name}</span>
              ) : (
                <Skeleton className="h-4 w-32" />
              )}
            </nav>
            <div className="flex items-center gap-2">
              <Badge variant="secondary" className="tabular-nums">
                Season {season}
              </Badge>
              <Badge variant="confidential">
                <Lock className="h-3 w-3" />
                Confidential
              </Badge>
              <div className="ml-2 flex items-center gap-1 border-l pl-3">
                <span className="text-sm text-muted-foreground">{email}</span>
                <Button variant="ghost" size="sm" onClick={signOut}>
                  <LogOut />
                  Sign out
                </Button>
              </div>
            </div>
          </div>
          {PortalTabs && (
            <Suspense fallback={null}>
              <PortalTabs />
            </Suspense>
          )}
        </header>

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
      </main>
    </div>
  )
}
