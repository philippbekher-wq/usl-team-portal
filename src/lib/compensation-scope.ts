import { useLocation } from 'react-router-dom'

import { usePortalAccess } from '@/lib/portal-access'
import { usePortalTeams } from '@/lib/portal-admin-queries'

/** A preview is a compensation-route choice, never a membership assignment. */
export function useCompensationScope() {
  const access = usePortalAccess()
  const location = useLocation()
  const preview = access.isSuccess && access.data.admin && location.pathname === '/'
  const teams = usePortalTeams(preview)
  const requested = preview ? new URLSearchParams(location.search).get('team') : null
  const assigned = access.data?.team_id ?? null
  const teamId = preview ? requested ?? assigned ?? teams.data?.[0]?.id ?? null : assigned
  return { preview, teamId, teams, requested, queryTeam: preview && teamId !== assigned ? teamId : null }
}
