import { useQuery } from '@tanstack/react-query'
import { FunctionsHttpError } from '@supabase/supabase-js'

import { db } from '@/approvals/lib/db'
import type { BatchFieldErrors, FieldErrors, SubmissionInput, BatchInput, Track } from '@/approvals/lib/rules'
import { useAuth } from '@/lib/auth'
import { supabase } from '@/lib/supabase'

// Reads go straight to Postgres, limited by RLS to the caller's own organization.
// Writes go through the "approvals" Edge Function.

function useUserId() {
  const { session } = useAuth()
  return session?.user.id
}

/**
 * Whether the user has a club team, which decides if the compensation tab applies.
 * Asks public.teams directly (RLS returns only the caller's own team), so the answer
 * is there straight away instead of waiting on the slower Airtable team summary.
 */
export function useHasTeam() {
  const userId = useUserId()
  return useQuery({
    queryKey: ['approvals', 'has-team', userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await db.from('teams').select('id').limit(1)
      if (error) throw error
      return data.length > 0
    },
  })
}

export function useOrganization() {
  const userId = useUserId()
  return useQuery({
    queryKey: ['approvals', 'organization', userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await db
        .from('approvals_organizations')
        .select('id, org_type, name, org_code, track, league:approvals_leagues(name)')
        .maybeSingle()
      if (error) throw error
      return data
    },
  })
}

export type Organization = NonNullable<ReturnType<typeof useOrganization>['data']>

export function useMaterialTypes() {
  const userId = useUserId()
  return useQuery({
    queryKey: ['approvals', 'material-types', userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await db
        .from('approvals_material_types')
        .select('code, label')
        .eq('is_active', true)
        .order('sort_order')
      if (error) throw error
      return data
    },
  })
}

export function useSponsors(organizationId: string | undefined) {
  return useQuery({
    queryKey: ['approvals', 'sponsors', organizationId],
    enabled: !!organizationId,
    queryFn: async () => {
      const { data, error } = await db.from('approvals_sponsors').select('id, name, status').order('name')
      if (error) throw error
      return data
    },
  })
}

export function useAffiliates(organizationId: string | undefined) {
  return useQuery({
    queryKey: ['approvals', 'affiliates', organizationId],
    enabled: !!organizationId,
    queryFn: async () => {
      const { data, error } = await db.from('approvals_affiliates').select('id, name, status').order('name')
      if (error) throw error
      return data
    },
  })
}

export type RosterPlayer = { id: string; full_name: string; team_name: string | null }

/** The API returns at most 1,000 rows at a time, and the league can see more than that. */
const ROSTER_PAGE_SIZE = 1000

export function useRoster(organizationId: string | undefined) {
  return useQuery({
    queryKey: ['approvals', 'roster', organizationId],
    enabled: !!organizationId,
    queryFn: async () => {
      const players: RosterPlayer[] = []
      for (let from = 0; ; from += ROSTER_PAGE_SIZE) {
        const { data, error } = await db
          .from('approvals_players')
          .select('id, full_name, team_name')
          .eq('is_active', true)
          .order('full_name')
          .order('id')
          .range(from, from + ROSTER_PAGE_SIZE - 1)
        if (error) throw error
        players.push(...data)
        if (data.length < ROSTER_PAGE_SIZE) return players
      }
    },
  })
}

/** True if this ID exists for the caller's organization (RLS hides everyone else's). */
export async function revisionExists(submissionCode: string) {
  const { data, error } = await db
    .from('approvals_submissions')
    .select('id')
    .eq('submission_code', submissionCode)
    .maybeSingle()
  if (error) throw error
  return !!data
}

export class ApprovalsError extends Error {
  readonly code: string
  readonly fields: FieldErrors & BatchFieldErrors

  constructor(code: string, fields: FieldErrors & BatchFieldErrors = {}) {
    super(code)
    this.code = code
    this.fields = fields
  }
}

async function callApprovals<T>(route: string, body: unknown): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>(`approvals/${route}`, { body: body as Record<string, unknown> })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const payload = await error.context.json().catch(() => null)
      throw new ApprovalsError(payload?.error ?? 'unknown', payload?.fields)
    }
    throw new ApprovalsError('network')
  }
  return data!
}

export type SubmissionResult = {
  submissionCode: string
  receivedAt: string
  replyBy: string | null
  track: Track
  version: number
  emailSent: boolean
  unsupportedFiles: string[]
}

export const submitSubmission = (idempotencyKey: string, input: SubmissionInput) =>
  callApprovals<SubmissionResult>('submit', { idempotencyKey, input })

export type BatchResult = { id: string; seasonYear: number; submittedAt: string; emailSent: boolean }

export const submitBatch = (idempotencyKey: string, input: BatchInput) =>
  callApprovals<BatchResult>('batch', { idempotencyKey, input })

/** Refreshes the player mirror if it's stale. The server decides whether anything runs. */
export const syncPlayers = (force = false) => callApprovals<{ synced: boolean }>('sync-players', { force })
