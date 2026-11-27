export type AccountAccess = {
  compensation_overview: boolean
  image_rights_approvals: boolean
  admin: boolean
  team_id: string | null
}
export const isPortalUuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)

/** Preview permission is explicit per endpoint; it never changes membership. */
export function resolvePortalTeam(
  account: AccountAccess,
  feature: 'compensation_overview' | 'image_rights_approvals' | undefined,
  requestedTeam: string | null,
  compensationPreview: boolean,
) {
  if (requestedTeam !== null && (feature === 'image_rights_approvals' || !compensationPreview || !account.admin))
    return { error: 'access_denied', status: 403 } as const
  if (requestedTeam !== null && !isPortalUuid(requestedTeam))
    return { error: 'bad_request', status: 400 } as const
  const canViewCompensation = account.compensation_overview || (compensationPreview && account.admin)
  const allowed = feature === 'compensation_overview' ? canViewCompensation
    : feature === 'image_rights_approvals' ? account.image_rights_approvals
      : canViewCompensation || account.image_rights_approvals
  if (!allowed) return { error: 'access_denied', status: 403 } as const
  const teamId = requestedTeam ?? account.team_id
  if (!teamId) return { error: 'no_team', status: 404 } as const
  return { teamId, canViewCompensation } as const
}

export type UserAccessInput = {
  team_id: string | null
  compensation_overview: boolean
  image_rights_approvals: boolean
} & ({ action: 'create-user'; email: string } | { action: 'update-user'; user_id: string })

/** Reject privilege/identity injection rather than copying request properties. */
export function parseAdminInput(body: unknown): UserAccessInput | { action: 'delete-user'; user_id: string } | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const value = body as Record<string, unknown>
  if (value.action === 'delete-user') {
    if (!isPortalUuid(value.user_id) || Object.keys(value).some(key => key !== 'action' && key !== 'user_id')) return null
    return { action: 'delete-user', user_id: value.user_id }
  }
  const creating = value.action === 'create-user'
  if (!creating && value.action !== 'update-user') return null
  const keys = new Set(['action', 'team_id', 'compensation_overview', 'image_rights_approvals', creating ? 'email' : 'user_id'])
  if (Object.keys(value).some(key => !keys.has(key))) return null
  if (typeof value.compensation_overview !== 'boolean' || typeof value.image_rights_approvals !== 'boolean') return null
  if (creating ? !isPortalUuid(value.team_id) : value.team_id !== null && !isPortalUuid(value.team_id)) return null
  const flags = { team_id: value.team_id as string | null, compensation_overview: value.compensation_overview, image_rights_approvals: value.image_rights_approvals }
  if (creating) {
    if (typeof value.email !== 'string') return null
    const email = value.email.trim().toLowerCase()
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null
    return { ...flags, action: 'create-user', email }
  }
  if (!isPortalUuid(value.user_id)) return null
  return { ...flags, action: 'update-user', user_id: value.user_id }
}
