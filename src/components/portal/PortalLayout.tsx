import { lazy, Suspense, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { ChevronRight, Lock, LogOut } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { TeamSidebar } from '@/components/portal/TeamSidebar'
import { useAuth } from '@/lib/auth'
import { PortalTeamContext, usePortalTeam } from '@/lib/portal'
import { useTeamSummary } from '@/lib/queries'
import { usePortalAccess } from '@/lib/portal-access'

const PortalTabs =
  import.meta.env.VITE_FEATURE_APPROVALS === 'true' ? lazy(() => import('@/approvals/components/PortalTabs')) : null
const ApprovalsSidebar =
  import.meta.env.VITE_FEATURE_APPROVALS === 'true' ? lazy(() => import('@/approvals/components/ApprovalsSidebar')) : null

const season = new Date().getFullYear()

function PortalHeader() {
  const { session, signOut } = useAuth()
  const summary = usePortalTeam()
  const team = summary.data

  return (
    <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur">
      <div className="mx-auto flex min-h-16 max-w-[1440px] flex-wrap items-center justify-between gap-y-2 px-4 py-3 sm:px-10 lg:h-16 lg:flex-nowrap lg:py-0">
        {summary.isError ? (
          <p className="min-w-0 truncate pr-4 text-sm font-medium">Image Rights Approvals</p>
        ) : (
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
            <a href="#" className="text-muted-foreground transition-smooth hover:text-foreground">
              Teams
            </a>
            <ChevronRight className="h-4 w-4 text-muted-foreground/60" />
            {team ? <span className="truncate font-medium">{team.name}</span> : <Skeleton className="h-4 w-32" />}
          </nav>
        )}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Badge variant="secondary" className="tabular-nums">
            Season {season}
          </Badge>
          <Badge variant="confidential">
            <Lock className="h-3 w-3" />
            Confidential
          </Badge>
          <div className="flex min-w-0 items-center gap-1 border-l pl-3 lg:ml-2">
            <span className="max-w-48 truncate text-sm text-muted-foreground lg:max-w-none">{session?.user.email}</span>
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
  )
}

/** One frame and one team-summary query for both portal tabs. */
export function PortalLayout({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth()
  const access = usePortalAccess()
  const location = useLocation()
  const summary = useTeamSummary()
  const isApprovals = !!PortalTabs && (location.pathname === '/approvals' || location.pathname.startsWith('/approvals/'))
  const isPortal = location.pathname === '/' || isApprovals
  const hasFeature = access.isSuccess && (access.data.compensation_overview || (!!PortalTabs && access.data.image_rights_approvals))
  const showFrame = !!session && !loading && hasFeature && isPortal && (!summary.isError || isApprovals)

  return (
    <PortalTeamContext.Provider value={summary}>
      <div className={showFrame ? 'min-h-screen' : undefined}>
        {showFrame && (summary.isError && ApprovalsSidebar ? (
          <Suspense fallback={<TeamSidebar team={summary.data} />}>
            <ApprovalsSidebar />
          </Suspense>
        ) : <TeamSidebar team={summary.data} />)}
        <div className={showFrame ? 'lg:pl-80' : undefined} role={showFrame ? 'main' : undefined}>
          {showFrame && <PortalHeader />}
          {/* Keep the route subtree mounted when auth hides/shows the frame.
              ApprovalsApp remembers deliberate sign-out separately from deep links. */}
          <div>{children}</div>
        </div>
      </div>
    </PortalTeamContext.Provider>
  )
}
