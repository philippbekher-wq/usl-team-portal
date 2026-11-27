import { useQuery } from '@tanstack/react-query'
import { FunctionsHttpError } from '@supabase/supabase-js'

import { db } from '@/approvals/lib/db'
import type { BatchFieldErrors, FieldErrors, SubmissionInput, BatchInput, Track } from '@/approvals/lib/rules'
import { useAuth } from '@/lib/auth'
import { supabase } from '@/lib/supabase'
import { usePortalAccess } from '@/lib/portal-access'

// Reads go straight to Postgres, limited by RLS to the caller's own organization.
// Writes go through the "approvals" Edge Function.

function useUserId() {
  const { session } = useAuth()
  const access = usePortalAccess()
  return access.isSuccess && access.data.image_rights_approvals ? session?.user.id : undefined
}

export function useOrganization() {
  const userId = useUserId()
  const access = usePortalAccess()
  return useQuery({
    queryKey: ['approvals', 'organization', userId, access.data?.team_id],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await db
        .from('approvals_organizations')
        .select('id, name, org_code, track, league:approvals_leagues(name)')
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

/** The club's own active players; RLS hides every other club's. */
export function useRoster(organizationId: string | undefined) {
  return useQuery({
    queryKey: ['approvals', 'roster', organizationId],
    enabled: !!organizationId,
    queryFn: async () => {
      const { data, error } = await db
        .from('approvals_players')
        .select('id, full_name')
        .eq('is_active', true)
        .order('full_name')
      if (error) throw error
      return data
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
