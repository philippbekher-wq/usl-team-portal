import { useEffect } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'

import { peekReturnTo } from '@/approvals/lib/returnTo'
import { cn } from '@/lib/utils'
import { usePortalAccess } from '@/lib/portal-access'

const TABS = [
  { to: '/', label: 'Compensation overview', feature: 'compensation_overview', end: true },
  { to: '/approvals', label: 'Image Rights Approvals', feature: 'image_rights_approvals', end: false },
] as const

/** The portal's top-level tabs. */
export default function PortalTabs() {
  const location = useLocation()
  const navigate = useNavigate()
  const access = usePortalAccess()

  // Finish a deep link that was interrupted by signing in: login always lands on "/".
  useEffect(() => {
    const returnTo = peekReturnTo()
    if (returnTo && location.pathname === '/' && access.isSuccess && access.data.compensation_overview && access.data.image_rights_approvals) navigate(returnTo, { replace: true })
  }, [location.pathname, navigate, access.isSuccess, access.data?.compensation_overview, access.data?.image_rights_approvals])

  return (
    <nav aria-label="Portal" className="mx-auto flex max-w-[1440px] gap-4 overflow-x-auto px-4 sm:gap-6 sm:px-10">
      {TABS.filter(tab => access.isSuccess && access.data[tab.feature]).map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end={tab.end}
          className={({ isActive }) =>
            cn(
              '-mb-px border-b-2 py-2.5 text-sm font-medium transition-smooth',
              isActive
                ? 'border-accent text-foreground'
                : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground',
            )
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  )
}
