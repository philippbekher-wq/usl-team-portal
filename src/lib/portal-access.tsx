import { createContext, useContext, useEffect, type ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ShieldOff } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { PortalStatusScreen } from '@/components/portal/PortalStatusScreen'
import { FullPageSpinner, useAuth } from '@/lib/auth'
import { supabase } from '@/lib/supabase'
import { availablePortalHome, hasPortalFeature, type PortalAccess, type PortalFeature } from '@/lib/portal-access-rules'
import { peekReturnTo } from '@/lib/portal-return-to'

type PortalAccount = PortalAccess & { team_id: string | null }
const NO_ACCESS: PortalAccount = { compensation_overview: false, image_rights_approvals: false, admin: false, team_id: null }
const APPROVALS_ENABLED = import.meta.env.VITE_FEATURE_APPROVALS === 'true'

function useAccessQuery() {
  const { session } = useAuth()
  const userId = session?.user.id
  return useQuery({
    queryKey: ['portal-access', userId],
    enabled: !!userId,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: 30_000,
    retry: 1,
    queryFn: async (): Promise<PortalAccount> => {
      const { data, error } = await supabase.from('team_portal_users')
        .select('team_id,compensation_overview,image_rights_approvals,admin').maybeSingle()
      if (error) throw error
      return data ?? NO_ACCESS
    },
  })
}

const AccessContext = createContext<ReturnType<typeof useAccessQuery> | null>(null)

export function PortalAccessProvider({ children }: { children: ReactNode }) {
  const query = useAccessQuery()
  const client = useQueryClient()
  const compensation = query.data?.compensation_overview
  const approvals = query.data?.image_rights_approvals
  const admin = query.data?.admin
  const canViewCompensation = query.isSuccess ? hasPortalFeature(query.data, 'compensation_overview') : undefined

  // Remove previously fetched feature data when an administrator revokes it.
  useEffect(() => {
    const keys = [
      ...(canViewCompensation === false ? ['compensation-histogram'] : []),
      ...(compensation === false ? ['league-players'] : []),
      ...(approvals === false ? ['approvals'] : []),
      ...(admin === false ? ['portal-admin'] : []),
    ]
    for (const key of keys) {
      void client.cancelQueries({ queryKey: [key] })
      client.removeQueries({ queryKey: [key] })
    }
    if (canViewCompensation === false || admin === false) {
      const predicate = (q: { queryKey: readonly unknown[] }) =>
        (q.queryKey[0] === 'team-summary' && ((canViewCompensation === false && q.queryKey[2] === true) || (admin === false && q.queryKey[4] === true))) ||
        (q.queryKey[0] === 'compensation-histogram' && admin === false && q.queryKey[4] === true)
      void client.cancelQueries({ predicate })
      client.removeQueries({ predicate })
    }
  }, [client, compensation, approvals, admin, canViewCompensation])

  return <AccessContext.Provider value={query}>{children}</AccessContext.Provider>
}

export function usePortalAccess() {
  const access = useContext(AccessContext)
  if (!access) throw new Error('usePortalAccess must be used within PortalAccessProvider')
  return access
}

export function RequirePortalAccess({ feature, children }: { feature: PortalFeature; children: ReactNode }) {
  const access = usePortalAccess()
  if (access.isPending) return <FullPageSpinner />
  if (access.isError) {
    return (
      <PortalStatusScreen icon={<AlertTriangle className="h-5 w-5" />} title="Couldn't check your access">
        <p>Try again to load the features available to your account.</p>
        <Button className="mt-6" onClick={() => access.refetch()}>Try again</Button>
      </PortalStatusScreen>
    )
  }
  if (!hasPortalFeature(access.data, feature)) {
    const home = availablePortalHome(access.data, APPROVALS_ENABLED)
    if (home) return <Navigate to={home === '/approvals' ? peekReturnTo() ?? home : home} replace />
    return (
      <PortalStatusScreen icon={<ShieldOff className="h-5 w-5" />} title="Portal access isn't enabled">
        Ask your league administrator to enable Compensation Overview or Image Rights Approvals for your account.
      </PortalStatusScreen>
    )
  }
  return children
}
