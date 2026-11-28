import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { useAuth } from '@/lib/auth'
import { usePortalAccess } from '@/lib/portal-access'
import { fetchPortalTeams, fetchPortalUsers, fetchLeagueOrganizations, fetchLeagueUsers, PortalAdminError } from '@/lib/portal-admin-api'

export function usePortalTeams(enabled = true) {
  return useAdminQuery('teams', fetchPortalTeams, enabled)
}

export function usePortalUsers() {
  return useAdminQuery('users', fetchPortalUsers, true)
}
export const useLeagueOrganizations = () => useAdminQuery('league-organizations', fetchLeagueOrganizations, true)
export const useLeagueUsers = () => useAdminQuery('league-users', fetchLeagueUsers, true)

function useAdminQuery<T>(name: string, fetcher: () => Promise<T>, enabled: boolean) {
  const { session } = useAuth()
  const access = usePortalAccess()
  const client = useQueryClient()
  const query = useQuery({
    queryKey: ['portal-admin', name, session?.user.id],
    enabled: enabled && !!session && access.isSuccess && access.data.admin,
    queryFn: fetcher,
    retry: false,
  })
  useEffect(() => {
    if (query.error instanceof PortalAdminError && ['not_admin', 'unauthorized'].includes(query.error.code))
      void client.invalidateQueries({ queryKey: ['portal-access'] })
  }, [client, query.error])
  return query
}
