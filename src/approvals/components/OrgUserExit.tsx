import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'

import { peekReturnTo } from '@/approvals/lib/returnTo'
import { useOrganization } from '@/approvals/lib/queries'
import { FullPageSpinner } from '@/lib/auth'

/**
 * For a signed-in user with no team. League users and extra club submitters belong
 * to an organization, so they go to the approvals tab; anyone else sees the existing
 * "no club linked" screen, passed in as the fallback.
 */
export default function OrgUserExit({ fallback }: { fallback: ReactNode }) {
  const organization = useOrganization()
  if (organization.isPending) return <FullPageSpinner />
  if (!organization.data) return fallback
  return <Navigate to={peekReturnTo() ?? '/approvals'} replace />
}
