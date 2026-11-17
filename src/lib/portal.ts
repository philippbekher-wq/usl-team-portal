import { createContext, useContext } from 'react'

import type { useTeamSummary } from '@/lib/queries'

type TeamSummaryQuery = ReturnType<typeof useTeamSummary>

export const PortalTeamContext = createContext<TeamSummaryQuery | null>(null)

export function usePortalTeam() {
  const team = useContext(PortalTeamContext)
  if (!team) throw new Error('usePortalTeam must be used within PortalLayout')
  return team
}
