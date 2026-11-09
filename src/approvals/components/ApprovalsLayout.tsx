import { NavLink, Outlet, useOutletContext } from 'react-router-dom'
import { AlertTriangle, Lock, LogOut, ShieldOff } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { TeamSidebar } from '@/components/portal/TeamSidebar'
import { OrgSidebar } from '@/approvals/components/OrgSidebar'
import PortalTabs from '@/approvals/components/PortalTabs'
import { useHasTeam, useOrganization, type Organization } from '@/approvals/lib/queries'
import { FullPageSpinner, useAuth } from '@/lib/auth'
import { useTeamSummary } from '@/lib/queries'
import { cn } from '@/lib/utils'

const season = new Date().getFullYear()

export function useOrg() {
  return useOutletContext<Organization>()
}

function EmptyState({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <Card className="mx-auto mt-12 max-w-lg p-10">
      <div className="mb-6 flex h-11 w-11 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
        {icon}
      </div>
      <h1 className="text-3xl font-bold">{title}</h1>
      <div className="mt-2 text-muted-foreground">{children}</div>
    </Card>
  )
}

/** The dashboard's own sidebar, for users with a club team. */
function ClubSidebar({ org }: { org: Organization | null | undefined }) {
  const summary = useTeamSummary()
  return summary.isError ? <OrgSidebar org={org} /> : <TeamSidebar team={summary.data} />
}

/** The same frame as the dashboard: sidebar, sticky header and portal tabs. */
export function ApprovalsLayout() {
  const { session, signOut } = useAuth()
  const organization = useOrganization()
  const hasTeam = useHasTeam()
  const org = organization.data

  if (organization.isPending || hasTeam.isPending) return <FullPageSpinner />

  // Sub-views. "My submissions" and the approved library will join these later.
  const subViews = [
    { to: '/approvals/new', label: 'New submission' },
    ...(org?.track === 'streamlined' ? [{ to: '/approvals/year-end', label: 'Year-end batch' }] : []),
  ]

  return (
    <div className="min-h-screen">
      {hasTeam.data ? <ClubSidebar org={org} /> : <OrgSidebar org={org} />}

      <main className="pl-80">
        <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur">
          <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between px-10">
            <p className="min-w-0 truncate pr-4 text-sm font-medium">{org?.name}</p>
            <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
              <Badge variant="secondary" className="tabular-nums">
                Season {season}
              </Badge>
              <Badge variant="confidential">
                <Lock className="h-3 w-3" />
                Confidential
              </Badge>
              <div className="ml-2 flex items-center gap-1 border-l pl-3">
                <span className="text-sm text-muted-foreground">{session?.user.email}</span>
                <Button variant="ghost" size="sm" onClick={signOut}>
                  <LogOut />
                  Sign out
                </Button>
              </div>
            </div>
          </div>
          <PortalTabs />
        </header>

        <div className="mx-auto max-w-4xl space-y-8 px-10 py-10">
          {organization.isError && (
            <EmptyState icon={<AlertTriangle className="h-5 w-5" />} title="Couldn't load your organization">
              <p>Something went wrong. Try again in a moment.</p>
              <Button className="mt-6" onClick={() => organization.refetch()}>
                Try again
              </Button>
            </EmptyState>
          )}

          {!organization.isError && !org && (
            <EmptyState icon={<ShieldOff className="h-5 w-5" />} title="Not available yet">
              Image Rights Approvals isn&apos;t set up for your account yet. Ask your league administrator to enable it.
            </EmptyState>
          )}

          {org && (
            <>
              <div className="space-y-2">
                <h1 className="text-4xl font-bold">Image Rights Approvals</h1>
                <p className="max-w-2xl text-muted-foreground">
                  Submit marketing that uses a player&apos;s likeness with a sponsor, and any product or giveaway, to
                  the USLPA for approval.
                </p>
              </div>

              {subViews.length > 1 && (
                <nav aria-label="Image Rights Approvals" className="flex gap-1 rounded-xl bg-secondary/70 p-1 w-fit">
                  {subViews.map((view) => (
                    <NavLink
                      key={view.to}
                      to={view.to}
                      className={({ isActive }) =>
                        cn(
                          'rounded-lg px-3.5 py-1.5 text-sm font-medium transition-smooth',
                          isActive ? 'bg-card text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground',
                        )
                      }
                    >
                      {view.label}
                    </NavLink>
                  ))}
                </nav>
              )}

              <Outlet context={org} />
            </>
          )}
        </div>
      </main>
    </div>
  )
}
