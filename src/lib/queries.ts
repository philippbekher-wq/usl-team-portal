import { useQuery } from '@tanstack/react-query'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { useLocation } from 'react-router-dom'

import { useAuth } from '@/lib/auth'
import { supabase } from '@/lib/supabase'
import { usePortalAccess } from '@/lib/portal-access'
import { hasPortalFeature } from '@/lib/portal-access-rules'
import { useCompensationScope } from '@/lib/compensation-scope'

/** The signed-in user's team, read from Airtable by the team-summary Edge Function. */
export type TeamSummary = {
  name: string
  league: string | null
  averageBaseCompensation: number | null
  averageSalary: number | null
  logoUrl: string | null
}

/** Error code returned by an Edge Function, e.g. "no_team", "no_league" or "airtable_failed". */
export class FunctionError extends Error {
  readonly code: string

  constructor(code: string) {
    super(code)
    this.code = code
  }
}

/** Codes that describe the data, not a transient failure; retrying won't help. */
const PERMANENT_CODES = new Set(['no_team', 'no_league', 'airtable_record_missing', 'access_denied'])
const retry = (count: number, error: Error) =>
  !(error instanceof FunctionError && PERMANENT_CODES.has(error.code)) && count < 1

/** Calls an Edge Function with GET, turning error responses into FunctionError. */
async function callFunction<T>(path: string): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>(path, { method: 'GET' })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const body = await error.context.json().catch(() => null)
      throw new FunctionError(body?.error ?? 'unknown')
    }
    throw new FunctionError('network')
  }
  return data!
}

export function useTeamSummary() {
  const { session } = useAuth()
  const access = usePortalAccess()
  const userId = session?.user.id
  const scope = useCompensationScope()
  const compensation = access.isSuccess && hasPortalFeature(access.data, 'compensation_overview')
  const { pathname } = useLocation()

  return useQuery({
    queryKey: ['team-summary', userId, compensation, scope.teamId, access.data?.admin],
    enabled: !['/users', '/league-users'].includes(pathname) && !!userId && access.isSuccess && (compensation || access.data.image_rights_approvals) && (!scope.preview || !!scope.teamId),
    retry,
    queryFn: () => callFunction<TeamSummary>(`team-summary${scope.queryTeam ? `?team=${encodeURIComponent(scope.queryTeam)}` : ''}`),
  })
}

export type Position = { name: string; category: string | null }

export type HistogramBand = { label: string; min: number; max: number | null }

/** League-wide player counts per compensation band, broken down by primary position. */
export type CompensationHistogram = {
  league: string
  positions: Position[]
  bands: HistogramBand[]
  /** Aligned with `bands`; keyed by position name ("__unassigned__" for none). */
  counts: Record<string, number[]>
}

export type HistogramMetric = 'base_compensation' | 'salary'

export function useCompensationHistogram(metric: HistogramMetric) {
  const { session } = useAuth()
  const access = usePortalAccess()
  const userId = session?.user.id
  const scope = useCompensationScope()

  return useQuery({
    queryKey: ['compensation-histogram', metric, userId, scope.teamId, access.data?.admin],
    enabled: !!userId && access.isSuccess && hasPortalFeature(access.data, 'compensation_overview') && !!scope.teamId,
    retry,
    queryFn: () =>
      callFunction<CompensationHistogram>(`compensation-histogram?metric=${metric}${scope.queryTeam ? `&team=${encodeURIComponent(scope.queryTeam)}` : ''}`),
  })
}

/** A league player row as shown in the League Players table. Dates are pre-formatted by Airtable. */
export type LeaguePlayer = {
  name: string
  team: string | null
  contractEnd: string | null
  optionNumber: string | null
  firstOptionEnd: string | null
  secondOptionEnd: string | null
}

export function useLeaguePlayers() {
  const { session } = useAuth()
  const access = usePortalAccess()
  const userId = session?.user.id

  return useQuery({
    queryKey: ['league-players', userId, access.data?.team_id],
    enabled: !!userId && access.data?.compensation_overview === true && !access.isError,
    retry,
    queryFn: async () =>
      (await callFunction<{ players: LeaguePlayer[] }>('league-players')).players,
  })
}
