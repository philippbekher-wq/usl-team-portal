import { NavLink, Outlet, useLocation, useOutletContext } from 'react-router-dom'
import { AlertTriangle, ShieldOff } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { PortalContentSpinner } from '@/components/portal/PortalContentSpinner'
import { useOrganization, type Organization } from '@/approvals/lib/queries'
import { cn } from '@/lib/utils'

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

/** Approvals content inside the persistent portal frame. */
export function ApprovalsLayout() {
  const organization = useOrganization()
  const org = organization.data
  const { pathname } = useLocation()
  const isForm = ['/approvals/new', '/approvals/year-end'].includes(pathname)

  if (organization.isPending) return <PortalContentSpinner />

  const subViews = [
    { to: '/approvals', label: 'Team submissions' },
    { to: '/approvals/new', label: 'New submission' },
    ...(org?.track === 'streamlined' ? [{ to: '/approvals/year-end', label: 'Year-end batch' }] : []),
  ]

  return (
    <div className={cn('mx-auto space-y-8 px-4 py-10 sm:px-10', isForm ? 'max-w-4xl' : 'max-w-6xl')}>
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
            <nav aria-label="Image Rights Approvals" className="flex w-fit max-w-full flex-wrap gap-1 rounded-xl bg-secondary/70 p-1">
              {subViews.map((view) => (
                <NavLink
                  key={view.to}
                  to={view.to}
                  end={view.to === '/approvals'}
                  className={({ isActive }) =>
                    cn(
                      'rounded-lg px-3.5 py-1.5 text-sm font-medium transition-smooth',
                      isActive || (view.to === '/approvals' && (pathname.startsWith('/approvals/submissions/') || pathname.startsWith('/approvals/batches/'))) ? 'bg-card text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground',
                    )
                  }
                >
                  {view.label}
                </NavLink>
              ))}
            </nav>
          )}

          <Outlet key={org.id} context={org} />
        </>
      )}
    </div>
  )
}
