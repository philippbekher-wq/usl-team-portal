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
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between px-10">
        {summary.isError ? (
          <p className="min-w-0 truncate pr-4 text-sm font-medium">Image Rights Approvals</p>
        ) : (
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm">
            <a href="#" className="text-muted-foreground transition-smooth hover:text-foreground">
              Teams
            </a>
            <ChevronRight className="h-4 w-4 text-muted-foreground/60" />
            {team ? <span className="font-medium">{team.name}</span> : <Skeleton className="h-4 w-32" />}
          </nav>
        )}
        <div className="flex items-center gap-2">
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
  const location = useLocation()
  const summary = useTeamSummary()
  const isApprovals = !!PortalTabs && (location.pathname === '/approvals' || location.pathname.startsWith('/approvals/'))
  const isPortal = location.pathname === '/' || isApprovals
  const showFrame = !!session && !loading && isPortal && (!summary.isError || isApprovals)

  return (
    <PortalTeamContext.Provider value={summary}>
      <div className={showFrame ? 'min-h-screen' : undefined}>
        {showFrame && (summary.isError && ApprovalsSidebar ? (
          <Suspense fallback={<TeamSidebar team={summary.data} />}>
            <ApprovalsSidebar />
          </Suspense>
        ) : <TeamSidebar team={summary.data} />)}
        <div className={showFrame ? 'pl-80' : undefined} role={showFrame ? 'main' : undefined}>
          {showFrame && <PortalHeader />}
          {/* Keep the route subtree mounted when auth hides/shows the frame.
              ApprovalsApp remembers deliberate sign-out separately from deep links. */}
          <div>{children}</div>
        </div>
      </div>
    </PortalTeamContext.Provider>
  )
}
