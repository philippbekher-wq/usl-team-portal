import { useEffect } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'

import { peekReturnTo } from '@/lib/portal-return-to'
import { cn } from '@/lib/utils'
import { usePortalAccess } from '@/lib/portal-access'
import { hasPortalFeature } from '@/lib/portal-access-rules'

const APPROVALS_ENABLED = import.meta.env.VITE_FEATURE_APPROVALS === 'true'
const TABS = [
  { to: '/', label: 'Compensation overview', feature: 'compensation_overview', end: true },
  ...(APPROVALS_ENABLED ? [{ to: '/approvals', label: 'Image Rights Approvals', feature: 'image_rights_approvals', end: false } as const] : []),
  { to: '/users', label: 'Team portal users', feature: 'admin', end: false },
  { to: '/league-users', label: 'League portal users', feature: 'admin', end: false },
] as const

export function PortalTabs() {
  const location = useLocation()
  const navigate = useNavigate()
  const access = usePortalAccess()
  const compensation = access.isSuccess && hasPortalFeature(access.data, 'compensation_overview')

  useEffect(() => {
    const returnTo = peekReturnTo()
    if (APPROVALS_ENABLED && returnTo && location.pathname === '/' && access.isSuccess && compensation && access.data.image_rights_approvals)
      navigate(returnTo, { replace: true })
  }, [location.pathname, navigate, access.isSuccess, compensation, access.data?.image_rights_approvals])

  return (
    <nav aria-label="Portal" className="mx-auto flex max-w-[1440px] flex-wrap gap-x-4 px-4 sm:gap-x-6 sm:px-10">
      {TABS.filter(tab => access.isSuccess && hasPortalFeature(access.data, tab.feature)).map(tab => (
        <NavLink key={tab.to} to={tab.to} end={tab.end} className={({ isActive }) => cn(
          '-mb-px shrink-0 border-b-2 py-2.5 text-sm font-medium transition-smooth',
          isActive ? 'border-accent text-foreground' : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground',
        )}>
          {tab.label}
        </NavLink>
      ))}
    </nav>
  )
}
