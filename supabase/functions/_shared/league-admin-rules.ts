import { isPortalUuid } from './portal-admin-rules.ts'

export type LeagueAdminInput =
  | { action: 'add-league-user'; email: string; organization_id: string; display_name: string | null }
  | { action: 'save-league-user'; user_id: string; organization_id: string; previous_organization_id: string; display_name: string | null; is_active: boolean }

/** League identity is an organization UUID, never a competition or club ID. */
export function parseLeagueAdminInput(body: unknown): LeagueAdminInput | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const value = body as Record<string, unknown>
  const adding = value.action === 'add-league-user'
  if (!adding && value.action !== 'save-league-user') return null
  const keys = new Set(['action', 'organization_id', 'display_name', ...(adding ? ['email'] : ['user_id', 'previous_organization_id', 'is_active'])])
  if (Object.keys(value).some(key => !keys.has(key)) || !isPortalUuid(value.organization_id)) return null
  if (value.display_name !== undefined && value.display_name !== null && typeof value.display_name !== 'string') return null
  const name = typeof value.display_name === 'string' ? value.display_name.trim() : null
  if (name && (name.length > 160 || [...name].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127))) return null
  const fields = { organization_id: value.organization_id, display_name: name || null }
  if (adding) {
    if (typeof value.email !== 'string') return null
    const email = value.email.trim().toLowerCase()
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null
    return { ...fields, action: 'add-league-user', email }
  }
  if (!isPortalUuid(value.user_id) || !isPortalUuid(value.previous_organization_id) || typeof value.is_active !== 'boolean') return null
  if (value.organization_id !== value.previous_organization_id && !value.is_active) return null
  return { ...fields, action: 'save-league-user', user_id: value.user_id, previous_organization_id: value.previous_organization_id, is_active: value.is_active }
}
