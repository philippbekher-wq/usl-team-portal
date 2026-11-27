import { FunctionsHttpError } from '@supabase/supabase-js'

import { supabase } from '@/lib/supabase'

export type PortalTeamOption = { id: string; name: string }
export type ManagedPortalUser = {
  user_id: string
  email: string | null
  team_id: string | null
  compensation_overview: boolean
  image_rights_approvals: boolean
  admin: boolean
  updated_at: string
}
export type UserAccessValues = Pick<ManagedPortalUser, 'team_id' | 'compensation_overview' | 'image_rights_approvals'>

const ERROR_MESSAGES: Record<string, string> = {
  not_admin: 'Administrator access is required. Refresh the page to check your access.',
  unauthorized: 'Your session has expired. Please sign in again.',
  user_exists: 'This email already has an account. Find the user below to update their access.',
  user_not_found: 'This account no longer exists. Refresh the users list.',
  invalid_team: 'Select an available team and try again.',
  bad_request: 'Check the email, team and access choices and try again.',
  user_creation_failed: 'The account could not be created. Check the email address and try again.',
  user_deletion_failed: 'The account could not be deleted. Please try again.',
}

export class PortalAdminError extends Error {
  readonly code: string

  constructor(code: string) {
    super(ERROR_MESSAGES[code] ?? 'Unable to complete this request. Please try again.')
    this.code = code
  }
}

async function request<T>(body: object): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>('team-portal-admin', { body })
  if (error) {
    const details = error instanceof FunctionsHttpError ? await error.context.json().catch(() => null) : null
    throw new PortalAdminError(details?.error ?? 'network')
  }
  return data!
}

export const fetchPortalTeams = async () => (await request<{ teams: PortalTeamOption[] }>({ action: 'teams' })).teams
export const fetchPortalUsers = async () => (await request<{ users: ManagedPortalUser[] }>({ action: 'list-users' })).users
export const createPortalUser = async (email: string, access: UserAccessValues) =>
  (await request<{ user: ManagedPortalUser }>({ action: 'create-user', email, ...access })).user
export const updatePortalUser = async (userId: string, access: UserAccessValues) =>
  (await request<{ user: ManagedPortalUser }>({ action: 'update-user', user_id: userId, ...access })).user
export const deletePortalUser = (userId: string) => request<{ user_id: string }>({ action: 'delete-user', user_id: userId })
