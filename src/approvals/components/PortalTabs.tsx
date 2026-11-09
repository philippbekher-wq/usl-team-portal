import { useEffect } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'

import { useHasTeam } from '@/approvals/lib/queries'
import { peekReturnTo } from '@/approvals/lib/returnTo'
import { cn } from '@/lib/utils'

/** The portal's top-level tabs. Users without a team only have the approvals tab. */
export default function PortalTabs() {
  const hasTeam = useHasTeam().data === true
  const location = useLocation()
  const navigate = useNavigate()

  // Finish a deep link that was interrupted by signing in: login always lands on "/".
  useEffect(() => {
    const returnTo = peekReturnTo()
    if (returnTo && location.pathname === '/') navigate(returnTo, { replace: true })
  }, [location.pathname, navigate])

  const tabs = [
    ...(hasTeam ? [{ to: '/', label: 'Compensation overview', end: true }] : []),
    { to: '/approvals', label: 'Image Rights Approvals', end: false },
  ]

  return (
    <nav aria-label="Portal" className="mx-auto flex max-w-[1440px] gap-6 px-10">
      {tabs.map((tab) => (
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
